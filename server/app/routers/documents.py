"""RESOURCE-1：所有文档接口统一校验团队成员。"""

from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Query, Request, Response, UploadFile
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.config import get_settings
from app.constants import SEARCH_MAX
from app.db import get_db
from app.deps import CurrentUser, MemberContext, bearer_scheme, get_current_user
from app.models import User
from app.schemas_document import DocumentCreate, DocumentListOut, DocumentOut, DocumentUpdate
from app.services import documents as service

router = APIRouter(tags=["team-documents"])
Db = Annotated[Session, Depends(get_db)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get(
    "/teams/{team_id}/documents",
    response_model=DocumentListOut,
    response_model_exclude_unset=True,
)
def list_documents(
    ctx: MemberContext,
    user: CurrentUser,
    db: Db,
    q: Annotated[str, Query(max_length=SEARCH_MAX)] = "",
    limit: Limit = 20,
    offset: Offset = 0,
):
    return service.list_documents(db, ctx, user, q, limit, offset)


@router.post("/teams/{team_id}/documents", status_code=201, response_model=DocumentOut)
def create_document(ctx: MemberContext, user: CurrentUser, db: Db, payload: DocumentCreate):
    return service.create_document(db, ctx, user, payload)


@router.get("/teams/{team_id}/documents/{document_id}", response_model=DocumentOut)
def get_document(ctx: MemberContext, user: CurrentUser, db: Db, document_id: int):
    return service.document_out(db, ctx, user, service.get_document(db, ctx, document_id))


@router.patch("/teams/{team_id}/documents/{document_id}", response_model=DocumentOut)
def update_document(
    ctx: MemberContext, user: CurrentUser, db: Db, document_id: int, payload: DocumentUpdate
):
    return service.update_document(db, ctx, user, document_id, payload)


@router.delete("/teams/{team_id}/documents/{document_id}", status_code=204, response_model=None)
def delete_document(
    ctx: MemberContext,
    user: CurrentUser,
    db: Db,
    document_id: int,
    version: Annotated[int, Query(ge=1)],
):
    service.delete_document(db, ctx, user, document_id, version)
    return Response(status_code=204)


@router.post("/teams/{team_id}/documents/files", status_code=201, response_model=DocumentOut)
def upload_document_file(
    ctx: MemberContext,
    user: CurrentUser,
    db: Db,
    file: Annotated[UploadFile, File()],
):
    """RESOURCE-2：上传文件资源；大小、扩展名、魔数由 service 校验。"""
    limit = get_settings().max_upload_bytes
    data = file.file.read(limit + 1)
    return service.upload_file(db, ctx, user, file.filename, data)


def download_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    request: Request,
    db: Db,
    token: Annotated[str, Query(max_length=4096)] = "",
) -> User:
    """ADR-009：`<img>`/`<object>` 无法带 Authorization 头，因此下载允许 `?token=`。

    Bearer 头仍然优先；两者都没有则 401。令牌只用于本次鉴权，不进入日志（日志记 user_id）。
    """
    return get_current_user(credentials, request, db, token)


DownloadUser = Annotated[User, Depends(download_user)]


@router.get("/teams/{team_id}/documents/{document_id}/download", response_model=None)
def download_document_file(
    ctx: MemberContext,
    user: DownloadUser,
    db: Db,
    document_id: int,
    inline: Annotated[int, Query(ge=0, le=1)] = 0,
):
    """RESOURCE-2：下载文件；inline=1 仅对图片/PDF 生效，其余强制附件。"""
    del user
    attachment, path, allow_inline = service.file_for_download(
        db, ctx, document_id, inline=bool(inline)
    )
    disposition = "inline" if allow_inline else "attachment"
    encoded = quote(attachment.filename)
    return Response(
        path.read_bytes(),
        media_type=attachment.mime,
        headers={
            "Content-Disposition": f"{disposition}; filename*=UTF-8''{encoded}",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
            # 显式注解资源类型：CSP 的 img-src/object-src 与下载行为的判定都依赖它。
            "Content-Type": attachment.mime,
        },
    )
