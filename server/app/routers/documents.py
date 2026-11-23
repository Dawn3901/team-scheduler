"""RESOURCE-1：所有文档接口统一校验团队成员。"""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import CurrentUser, MemberContext
from app.schemas_document import DocumentCreate, DocumentUpdate
from app.services import documents as service

router = APIRouter(tags=["team-documents"])
Db = Annotated[Session, Depends(get_db)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.get("/teams/{team_id}/documents")
def list_documents(
    ctx: MemberContext,
    user: CurrentUser,
    db: Db,
    q: Annotated[str, Query(max_length=100)] = "",
    limit: Limit = 20,
    offset: Offset = 0,
):
    return service.list_documents(db, ctx, user, q, limit, offset)


@router.post("/teams/{team_id}/documents", status_code=201)
def create_document(ctx: MemberContext, user: CurrentUser, db: Db, payload: DocumentCreate):
    return service.create_document(db, ctx, user, payload)


@router.get("/teams/{team_id}/documents/{document_id}")
def get_document(ctx: MemberContext, user: CurrentUser, db: Db, document_id: int):
    return service.document_out(db, ctx, user, service.get_document(db, ctx, document_id))


@router.patch("/teams/{team_id}/documents/{document_id}")
def update_document(
    ctx: MemberContext, user: CurrentUser, db: Db, document_id: int, payload: DocumentUpdate
):
    return service.update_document(db, ctx, user, document_id, payload)


@router.delete("/teams/{team_id}/documents/{document_id}", status_code=204)
def delete_document(
    ctx: MemberContext,
    user: CurrentUser,
    db: Db,
    document_id: int,
    version: Annotated[int, Query(ge=1)],
):
    service.delete_document(db, ctx, user, document_id, version)
    return Response(status_code=204)
