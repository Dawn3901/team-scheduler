"""认证路由：注册、登录、当前用户。"""

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import CurrentUser
from app.errors import ApiError
from app.models import User
from app.schemas import AuthResponse, LoginRequest, RegisterRequest, UpdateMeRequest, UserOut
from app.security import (
    CSRF_COOKIE,
    SESSION_COOKIE,
    create_access_token,
    create_csrf_token,
)
from app.services.auth import authenticate_user, register_user, update_user_profile
from app.services.avatars import avatar_url
from app.services.login_rate_limit import client_ip, login_rate_limiter

router = APIRouter(prefix="/auth", tags=["auth"])


def _user_out(user: User) -> UserOut:
    return UserOut.model_validate(user).model_copy(update={"avatar_url": avatar_url(user)})


def _auth_response(user_id: int, username: str, user_out: UserOut) -> AuthResponse:
    return AuthResponse(
        access_token=create_access_token(user_id, username),
        user=user_out,
    )


def _set_auth_cookies(response: Response, token: str) -> None:
    settings = get_settings()
    max_age = settings.access_token_expire_days * 86_400
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=max_age,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        CSRF_COOKIE,
        create_csrf_token(),
        max_age=max_age,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
    )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> AuthResponse:
    user = register_user(db, payload)
    result = _auth_response(user.id, user.username, _user_out(user))
    _set_auth_cookies(response, result.access_token)
    return result


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> AuthResponse:
    ip = client_ip(request)
    login_rate_limiter.check(ip, payload.username)
    try:
        user = authenticate_user(db, payload)
    except ApiError as exc:
        # 用户不存在与密码错误同一 code，都计入失败；其他异常不计数。
        if exc.code == "INVALID_CREDENTIALS":
            login_rate_limiter.record_failure(ip, payload.username)
        raise
    login_rate_limiter.reset(ip, payload.username)
    result = _auth_response(user.id, user.username, _user_out(user))
    _set_auth_cookies(response, result.access_token)
    return result


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> UserOut:
    return _user_out(user)


@router.patch("/me", response_model=UserOut)
def update_me(
    payload: UpdateMeRequest,
    user: CurrentUser,
    db: Annotated[Session, Depends(get_db)],
) -> UserOut:
    updated = update_user_profile(db, user, payload)
    return _user_out(updated)


@router.post("/logout", status_code=204, response_model=None)
def logout(response: Response) -> Response:
    _clear_auth_cookies(response)
    response.status_code = 204
    return response
