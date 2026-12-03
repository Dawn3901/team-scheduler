"""认证依赖：从 Bearer token 解析当前用户；团队依赖：校验成员身份。"""

import secrets
from dataclasses import dataclass
from typing import Annotated

import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.errors import ApiError
from app.models import Team, TeamMember, User
from app.security import CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE, decode_access_token

bearer_scheme = HTTPBearer(auto_error=False)
UNAUTHORIZED_HEADERS = {"WWW-Authenticate": "Bearer"}


def _unauthorized() -> ApiError:
    return ApiError(
        401,
        "UNAUTHORIZED",
        "请先登录",
        headers=UNAUTHORIZED_HEADERS,
    )


def _not_found() -> ApiError:
    return ApiError(404, "NOT_FOUND", "资源不存在")


SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def _verify_csrf(request: Request) -> None:
    cookie = request.cookies.get(CSRF_COOKIE, "")
    header = request.headers.get(CSRF_HEADER, "")
    if not cookie or not header or not secrets.compare_digest(cookie, header):
        raise ApiError(403, "FORBIDDEN", "CSRF 校验失败，请刷新页面后重试")


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    token: str = "",
) -> User:
    """认证：Bearer 头优先，其次 HttpOnly Cookie；Cookie 写请求必须带 CSRF 头。"""
    used_cookie = False
    if credentials is None and token:
        credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    if credentials is None:
        cookie_token = request.cookies.get(SESSION_COOKIE)
        if cookie_token:
            credentials = HTTPAuthorizationCredentials(
                scheme="Bearer", credentials=cookie_token
            )
            used_cookie = True
    if credentials is None:
        raise _unauthorized()
    if used_cookie and request.method not in SAFE_METHODS:
        _verify_csrf(request)

    try:
        payload = decode_access_token(credentials.credentials)
    except jwt.InvalidTokenError:
        raise _unauthorized() from None

    try:
        user_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError):
        raise _unauthorized() from None

    user = db.get(User, user_id)
    if user is None:
        raise _unauthorized()
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_optional_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    request: Request,
    db: Annotated[Session, Depends(get_db)],
) -> User | None:
    """用于公开资源（如 `/users/{id}/avatar/{v}`）：Bearer 或 Cookie 有效则返回用户。"""
    token = credentials.credentials if credentials else request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    try:
        user_id = int(decode_access_token(token)["sub"])
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError):
        return None
    return db.get(User, user_id)


OptionalUser = Annotated[User | None, Depends(get_optional_user)]


@dataclass(frozen=True)
class TeamContext:
    team: Team
    member: TeamMember


def require_member(
    team_id: int,
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
) -> TeamContext:
    """校验当前用户是团队活跃成员；团队不存在/已删除/非成员统一 404。"""
    team = db.get(Team, team_id)
    if team is None or team.deleted_at is not None:
        raise _not_found()

    member = db.scalar(
        select(TeamMember).where(
            TeamMember.team_id == team_id,
            TeamMember.user_id == user.id,
            TeamMember.status == "active",
        )
    )
    if member is None:
        raise _not_found()
    return TeamContext(team=team, member=member)


MemberContext = Annotated[TeamContext, Depends(require_member)]


def require_admin(ctx: MemberContext) -> TeamContext:
    if ctx.member.role not in ("owner", "admin"):
        raise ApiError(403, "FORBIDDEN", "需要管理员权限")
    return ctx


def require_owner(ctx: MemberContext) -> TeamContext:
    if ctx.member.role != "owner":
        raise ApiError(403, "FORBIDDEN", "需要所有者权限")
    return ctx


AdminContext = Annotated[TeamContext, Depends(require_admin)]
OwnerContext = Annotated[TeamContext, Depends(require_owner)]
