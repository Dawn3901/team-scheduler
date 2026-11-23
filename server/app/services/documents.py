"""RESOURCE-1：团队文档隔离、软删除与原子版本检测。"""

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.deps import TeamContext
from app.errors import ApiError
from app.models import TeamDocument, User, now_utc
from app.schemas_document import DocumentCreate, DocumentUpdate
from app.services.work import text_value, timestamp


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
    data = {
        "id": doc.id,
        "team_id": doc.team_id,
        "title": doc.title,
        "excerpt": doc.content[:140],
        "created_by": doc.created_by,
        "updated_by": doc.updated_by,
        "creator_name": creator.display_name if creator else "已离开的成员",
        "editor_name": editor.display_name if editor else "已离开的成员",
        "version": doc.version,
        "created_at": timestamp(doc.created_at),
        "updated_at": timestamp(doc.updated_at),
        "can_delete": can_delete(ctx, doc, user),
    }
    if detail:
        data["content"] = doc.content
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


def _validate(payload: DocumentCreate) -> str:
    title = text_value(payload.title, 100, required=True)
    if len(payload.content) > 100000:
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "文档正文最多100000个字符")
    return title


def create_document(db: Session, ctx: TeamContext, user: User, payload: DocumentCreate) -> dict:
    title = _validate(payload)
    doc = TeamDocument(
        team_id=ctx.team.id,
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
    _write(db, doc, version, {"deleted_at": now_utc(), "updated_by": user.id})
