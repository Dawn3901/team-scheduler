"""RESOURCE-1：团队文档隔离、软删除与原子版本检测。"""

import json
from pathlib import Path

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.constants import DOCUMENT_CONTENT_MAX, DOCUMENT_TITLE_MAX
from app.deps import TeamContext
from app.errors import ApiError
from app.models import TeamDocument, TeamDocumentFile, User, now_utc
from app.schemas_document import DocumentCreate, DocumentUpdate
from app.services import storage
from app.services.work import text_value, timestamp

KINDS = {"markdown", "spreadsheet", "file"}
SPREADSHEET_MAX_BYTES = DOCUMENT_CONTENT_MAX
SPREADSHEET_MAX_ROWS = 200
SPREADSHEET_MAX_COLUMNS = 20


def can_delete(ctx: TeamContext, doc: TeamDocument, user: User) -> bool:
    return doc.created_by == user.id or ctx.member.role in {"admin", "owner"}


def get_document(db: Session, ctx: TeamContext, document_id: int) -> TeamDocument:
    doc = db.get(TeamDocument, document_id)
    if doc is None or doc.team_id != ctx.team.id or doc.deleted_at is not None:
        raise ApiError(404, "NOT_FOUND", "文档不存在")
    return doc


def document_out(
    db: Session, ctx: TeamContext, user: User, doc: TeamDocument, *, detail: bool = True
) -> dict:
    creator, editor = db.get(User, doc.created_by), db.get(User, doc.updated_by)
    attachment = db.get(TeamDocumentFile, doc.id)
    data = {
        "id": doc.id,
        "team_id": doc.team_id,
        "kind": doc.kind,
        "title": doc.title,
        "excerpt": doc.content[:140] if doc.kind != "file" else "",
        "created_by": doc.created_by,
        "updated_by": doc.updated_by,
        "creator_name": creator.display_name if creator else "已离开的成员",
        "editor_name": editor.display_name if editor else "已离开的成员",
        "version": doc.version,
        "created_at": timestamp(doc.created_at),
        "updated_at": timestamp(doc.updated_at),
        "can_delete": can_delete(ctx, doc, user),
        "file": (
            {
                "filename": attachment.filename,
                "mime": attachment.mime,
                "size": attachment.size,
                "inline": storage.is_inline(attachment.filename),
            }
            if attachment is not None
            else None
        ),
    }
    if detail:
        data["content"] = "" if doc.kind == "file" else doc.content
    return data


def list_documents(
    db: Session, ctx: TeamContext, user: User, q: str, limit: int, offset: int
) -> dict:
    query = select(TeamDocument).where(
        TeamDocument.team_id == ctx.team.id, TeamDocument.deleted_at.is_(None)
    )
    if q.strip():
        query = query.where(TeamDocument.title.contains(q.strip(), autoescape=True))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    docs = db.scalars(
        query.order_by(TeamDocument.updated_at.desc(), TeamDocument.id.desc())
        .offset(offset)
        .limit(limit)
    )
    return {
        "items": [document_out(db, ctx, user, doc, detail=False) for doc in docs],
        "total": total,
    }


def _validate(payload: DocumentCreate, *, allow_file: bool = False) -> str:
    title = text_value(payload.title, DOCUMENT_TITLE_MAX, required=True)
    if payload.kind not in KINDS:
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "资源类型不正确")
    if payload.kind == "file" and not allow_file:
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "文件资源请使用上传接口")
    if len(payload.content) > DOCUMENT_CONTENT_MAX:
        raise ApiError(422, "UNPROCESSABLE_ENTITY", f"文档正文最多{DOCUMENT_CONTENT_MAX}个字符")
    if payload.kind == "spreadsheet":
        _validate_sheet(payload.content)
    return title


def _validate_sheet(content: str) -> None:
    """表格 JSON 结构/大小校验（ADR-008：A 档网格 + 乐观锁）。"""
    if len(content) > SPREADSHEET_MAX_BYTES:
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "表格数据过大")
    try:
        sheet = json.loads(content or "{}")
    except ValueError as exc:
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "表格数据格式不正确") from exc
    if not isinstance(sheet, dict):
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "表格数据格式不正确")
    columns, rows = sheet.get("columns", []), sheet.get("rows", [])
    if not isinstance(columns, list) or not isinstance(rows, list):
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "表格数据格式不正确")
    if len(columns) > SPREADSHEET_MAX_COLUMNS or len(rows) > SPREADSHEET_MAX_ROWS:
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "表格最多20列、200行")
    for column in columns:
        if not isinstance(column, dict) or not isinstance(column.get("id"), str):
            raise ApiError(422, "UNPROCESSABLE_ENTITY", "表格列定义不正确")
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("cells", {}), dict):
            raise ApiError(422, "UNPROCESSABLE_ENTITY", "表格行定义不正确")


def create_document(db: Session, ctx: TeamContext, user: User, payload: DocumentCreate) -> dict:
    title = _validate(payload)
    doc = TeamDocument(
        team_id=ctx.team.id,
        kind=payload.kind,
        title=title,
        content=payload.content,
        created_by=user.id,
        updated_by=user.id,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return document_out(db, ctx, user, doc)


def _write(db: Session, doc: TeamDocument, version: int, values: dict) -> None:
    result = db.execute(
        update(TeamDocument)
        .where(
            TeamDocument.id == doc.id,
            TeamDocument.team_id == doc.team_id,
            TeamDocument.deleted_at.is_(None),
            TeamDocument.version == version,
        )
        .values(**values, version=version + 1, updated_at=now_utc())
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        db.rollback()
        raise ApiError(409, "CONFLICT", "文档已被更新，请保留当前草稿并重新加载最新版本")
    db.commit()
    db.refresh(doc)


def update_document(
    db: Session, ctx: TeamContext, user: User, document_id: int, payload: DocumentUpdate
) -> dict:
    doc = get_document(db, ctx, document_id)
    if doc.kind == "file":
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "文件资源不支持编辑，请重新上传")
    title = _validate(payload)
    _write(
        db,
        doc,
        payload.version,
        {"title": title, "content": payload.content, "updated_by": user.id},
    )
    return document_out(db, ctx, user, doc)


def delete_document(
    db: Session, ctx: TeamContext, user: User, document_id: int, version: int
) -> None:
    doc = get_document(db, ctx, document_id)
    if not can_delete(ctx, doc, user):
        raise ApiError(403, "FORBIDDEN", "仅作者或管理员可以删除文档")
    attachment = db.get(TeamDocumentFile, doc.id)
    _write(db, doc, version, {"deleted_at": now_utc(), "updated_by": user.id})
    if attachment is not None:
        # 字节文件在软删除后同步移除；失败只影响磁盘清理，不回滚业务。
        storage.remove(Path(get_settings().files_dir), doc.team_id, attachment.stored_name)
        db.delete(attachment)
        db.commit()


def team_file_bytes(db: Session, team_id: int) -> int:
    """团队已上传文件的累计字节数（软删除的记录已无文件元数据）。"""
    return (
        db.scalar(
            select(func.coalesce(func.sum(TeamDocumentFile.size), 0)).where(
                TeamDocumentFile.document_id == TeamDocument.id,
                TeamDocument.team_id == team_id,
            )
        )
        or 0
    )


def upload_file(
    db: Session, ctx: TeamContext, user: User, filename: str | None, data: bytes
) -> dict:
    """RESOURCE-2：创建 kind=file 资源；先校验再落盘，失败不留半成品。"""
    settings = get_settings()
    name, extension = storage.normalize_filename(filename)
    storage.validate_content(data, extension, settings.max_upload_bytes)
    if team_file_bytes(db, ctx.team.id) + len(data) > settings.max_team_files_bytes:
        raise ApiError(
            422,
            "QUOTA_EXCEEDED",
            f"团队资源空间已满（上限 {settings.max_team_files_bytes // (1024 * 1024)} MB）",
        )
    stored_name, digest = storage.save(Path(settings.files_dir), ctx.team.id, data)
    try:
        doc = TeamDocument(
            team_id=ctx.team.id,
            kind="file",
            title=name,
            content="",
            created_by=user.id,
            updated_by=user.id,
        )
        db.add(doc)
        db.flush()
        db.add(
            TeamDocumentFile(
                document_id=doc.id,
                filename=name,
                mime=storage.mime_for(extension),
                size=len(data),
                sha256=digest,
                stored_name=stored_name,
            )
        )
        db.commit()
    except Exception:
        db.rollback()
        storage.remove(Path(settings.files_dir), ctx.team.id, stored_name)
        raise
    db.refresh(doc)
    return document_out(db, ctx, user, doc)


def file_for_download(
    db: Session, ctx: TeamContext, document_id: int, *, inline: bool
) -> tuple[TeamDocumentFile, Path, bool]:
    """返回 (元数据, 磁盘路径, 是否允许内联)；缺文件按 404 处理。"""
    doc = get_document(db, ctx, document_id)
    attachment = db.get(TeamDocumentFile, doc.id)
    if doc.kind != "file" or attachment is None:
        raise ApiError(404, "NOT_FOUND", "文件不存在")
    path = storage.locate(Path(get_settings().files_dir), doc.team_id, attachment.stored_name)
    if path is None:
        raise ApiError(404, "NOT_FOUND", "文件不存在")
    allow_inline = inline and storage.is_inline(attachment.filename)
    return attachment, path, allow_inline
