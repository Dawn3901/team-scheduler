"""AI 助手入口；每次请求重新验证团队成员身份。"""

from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import CurrentUser, MemberContext
from app.schemas_assistant import AiCredentialIn, AiCredentialStatusOut
from app.services import ai_credentials
from app.services.ai_rate_limit import ai_rate_limiter
from app.services.assistant import ChatRequest, ChatResponse, chat

router = APIRouter(tags=["assistant"])


@router.post("/teams/{team_id}/assistant/chat", response_model=ChatResponse)
def assistant_chat(
    ctx: MemberContext,
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
    payload: ChatRequest,
) -> ChatResponse:
    ai_rate_limiter.check(user.id)
    return chat(db, ctx, user, payload)


@router.get("/me/ai-credentials", response_model=AiCredentialStatusOut)
def get_ai_credentials(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    return ai_credentials.status(db, user)


@router.put("/me/ai-credentials", response_model=AiCredentialStatusOut)
def put_ai_credentials(
    payload: AiCredentialIn,
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
):
    return ai_credentials.save(
        db,
        user,
        api_key=payload.api_key.get_secret_value(),
        base_url=payload.base_url,
        model=payload.model,
    )


@router.delete("/me/ai-credentials", status_code=204, response_model=None)
def delete_ai_credentials(user: CurrentUser, db: Annotated[Session, Depends(get_db)]):
    ai_credentials.delete(db, user)
    return Response(status_code=204)
