"""W1-05 认证接口测试（AUTH-1..4, 6）。"""

import logging
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import User
from app.security import create_access_token, decode_access_token, verify_password
from app.services import login_rate_limit as login_rate_limit_module

PASSWORD = "correct-horse"


def _register(
    client: TestClient,
    *,
    username: str = "lin",
    password: str = PASSWORD,
    display_name: str = "林",
    email: str | None = None,
):
    payload = {
        "username": username,
        "display_name": display_name,
        "password": password,
    }
    if email is not None:
        payload["email"] = email
    return client.post("/api/v1/auth/register", json=payload)


def _login(client: TestClient, *, username: str = "lin", password: str = PASSWORD):
    return client.post(
        "/api/v1/auth/login",
        json={"username": username, "password": password},
    )


def _auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_register_returns_201_token_and_safe_user(client: TestClient, db: Session) -> None:
    response = _register(client)

    assert response.status_code == 201
    body = response.json()
    assert body["token_type"] == "bearer"
    # CR-015：新增可空的 avatar_url（未上传头像时为 null）。
    # 个人日历修复：新增只读 timezone（IANA），旧客户端可忽略。
    assert set(body["user"]) == {
        "id",
        "username",
        "display_name",
        "avatar_color",
        "timezone",
        "avatar_url",
    }
    assert body["user"]["avatar_url"] is None
    assert body["user"]["timezone"] == "Asia/Shanghai"
    assert body["user"]["username"] == "lin"
    assert "password" not in response.text
    assert "password_hash" not in response.text

    token_payload = decode_access_token(body["access_token"])
    assert token_payload["sub"] == str(body["user"]["id"])
    assert token_payload["username"] == "lin"
    assert token_payload["exp"] - token_payload["iat"] == 7 * 24 * 3600

    user = db.scalar(select(User).where(User.username == "lin"))
    assert user is not None
    assert user.password_hash != PASSWORD
    assert user.password_hash.startswith("$2b$12$")
    assert verify_password(PASSWORD, user.password_hash)


def test_register_duplicate_username_is_409(client: TestClient, db: Session) -> None:
    assert _register(client).status_code == 201

    response = _register(client)

    assert response.status_code == 409
    assert response.json()["code"] == "USERNAME_TAKEN"
    assert db.scalar(select(User).where(User.username == "lin")) is not None
    assert db.scalar(select(func.count()).select_from(User)) == 1


def test_register_short_password_is_422(client: TestClient) -> None:
    response = _register(client, password="1234567")

    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_PASSWORD"
    assert "至少 8 位" in response.json()["message"]


def test_register_too_long_password_is_422(client: TestClient) -> None:
    response = _register(client, password="a" * 73)

    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_PASSWORD"


def test_register_duplicate_email_is_409(client: TestClient) -> None:
    assert _register(client, username="lin", email="lin@example.com").status_code == 201

    response = _register(client, username="chen", email="lin@example.com")

    assert response.status_code == 409
    assert response.json()["code"] == "CONFLICT"
    assert response.json()["details"] == {"field": "email"}


def test_register_allows_multiple_empty_emails(client: TestClient) -> None:
    assert _register(client, username="lin").status_code == 201
    assert _register(client, username="chen").status_code == 201


def test_register_missing_fields_is_400(client: TestClient) -> None:
    response = client.post("/api/v1/auth/register", json={"username": "lin"})

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"


def test_login_returns_token_and_user(client: TestClient) -> None:
    assert _register(client).status_code == 201

    response = _login(client)

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["username"] == "lin"
    assert decode_access_token(body["access_token"])["sub"] == str(body["user"]["id"])


def test_login_wrong_password_is_401(client: TestClient) -> None:
    assert _register(client).status_code == 201

    response = _login(client, password="wrong-password")

    assert response.status_code == 401
    assert response.json()["code"] == "INVALID_CREDENTIALS"


def test_login_rate_limited_after_five_failures(client: TestClient) -> None:
    """AUTH-7：同一 IP + 用户名 5 次/分钟；第 6 次在密码校验前返回 429。"""
    assert _register(client).status_code == 201
    for _ in range(5):
        assert _login(client, password="wrong-password").status_code == 401

    response = _login(client, password="wrong-password")

    assert response.status_code == 429
    assert response.json()["code"] == "RATE_LIMITED"
    # 5 次 bcrypt 失败本身耗时约 1 秒，剩余窗口可能是 59 或 60 秒。
    assert 1 <= int(response.headers["Retry-After"]) <= 60
    # 窗口内即使密码正确也拒绝，避免用正确密码探测限流状态或绕过。
    assert _login(client).status_code == 429


def test_login_rate_limit_is_per_username(client: TestClient) -> None:
    assert _register(client, username="lin").status_code == 201
    assert _register(client, username="chen").status_code == 201
    for _ in range(5):
        assert _login(client, username="lin", password="wrong-password").status_code == 401

    assert _login(client, username="lin", password="wrong-password").status_code == 429
    assert _login(client, username="chen").status_code == 200


def test_login_success_resets_failure_window(client: TestClient) -> None:
    assert _register(client).status_code == 201
    for _ in range(4):
        assert _login(client, password="wrong-password").status_code == 401

    assert _login(client).status_code == 200

    for _ in range(5):
        assert _login(client, password="wrong-password").status_code == 401
    assert _login(client, password="wrong-password").status_code == 429


def test_login_rate_limit_applies_to_unknown_user(client: TestClient) -> None:
    """未知用户也计数，避免通过响应差异枚举用户名或绕过限流。"""
    for _ in range(5):
        assert _login(client, username="nobody", password="wrong-password").status_code == 401

    response = _login(client, username="nobody", password="wrong-password")

    assert response.status_code == 429
    assert response.json()["code"] == "RATE_LIMITED"


def test_login_rate_limit_uses_forwarded_ip_when_trusted(
    client: TestClient, monkeypatch,
) -> None:
    """TRUST_PROXY_HEADERS=1 时按 X-Forwarded-For 最后一跳区分客户端。"""
    monkeypatch.setattr(
        login_rate_limit_module,
        "get_settings",
        lambda: SimpleNamespace(trust_proxy_headers=True),
    )
    assert _register(client).status_code == 201

    first_ip = {"X-Forwarded-For": "198.51.100.7, 10.0.0.1"}
    for _ in range(5):
        assert client.post(
            "/api/v1/auth/login",
            json={"username": "lin", "password": "wrong-password"},
            headers=first_ip,
        ).status_code == 401
    assert client.post(
        "/api/v1/auth/login",
        json={"username": "lin", "password": "wrong-password"},
        headers=first_ip,
    ).status_code == 429

    # 另一个客户端 IP 的同名用户不受影响。
    assert client.post(
        "/api/v1/auth/login",
        json={"username": "lin", "password": PASSWORD},
        headers={"X-Forwarded-For": "198.51.100.8"},
    ).status_code == 200


def test_login_unknown_user_uses_same_error(client: TestClient) -> None:
    response = _login(client, username="nobody")

    assert response.status_code == 401
    assert response.json()["code"] == "INVALID_CREDENTIALS"
    assert response.json()["message"] == "用户名或密码错误"


def test_me_requires_token(client: TestClient) -> None:
    response = client.get("/api/v1/auth/me")

    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"
    assert response.headers["www-authenticate"] == "Bearer"


def test_me_returns_current_user(client: TestClient) -> None:
    register = _register(client)
    token = register.json()["access_token"]

    response = client.get("/api/v1/auth/me", headers=_auth_headers(token))

    assert response.status_code == 200
    assert response.json() == register.json()["user"]


def test_me_returns_configured_timezone(client: TestClient, db: Session) -> None:
    register = _register(client)
    token = register.json()["access_token"]
    user = db.scalar(select(User).where(User.username == "lin"))
    assert user is not None
    user.timezone = "America/New_York"
    db.commit()

    response = client.get("/api/v1/auth/me", headers=_auth_headers(token))

    assert response.status_code == 200
    assert response.json()["timezone"] == "America/New_York"


def test_me_rejects_malformed_token(client: TestClient) -> None:
    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not-a-jwt"},
    )

    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


def test_me_rejects_expired_token(client: TestClient) -> None:
    register = _register(client)
    user = register.json()["user"]
    expired = create_access_token(
        user["id"],
        user["username"],
        now=datetime.now(UTC) - timedelta(days=8),
    )

    response = client.get("/api/v1/auth/me", headers=_auth_headers(expired))

    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


def test_me_rejects_token_for_deleted_user(client: TestClient, db: Session) -> None:
    register = _register(client)
    token = register.json()["access_token"]
    user = db.scalar(select(User).where(User.username == "lin"))
    assert user is not None

    db.delete(user)
    db.commit()

    response = client.get("/api/v1/auth/me", headers=_auth_headers(token))

    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


def test_patch_me_updates_display_name_and_color(client: TestClient) -> None:
    register = _register(client)
    token = register.json()["access_token"]

    response = client.patch(
        "/api/v1/auth/me",
        headers=_auth_headers(token),
        json={"display_name": "林同学", "avatar_color": "#16A34A"},
    )

    assert response.status_code == 200
    assert response.json()["display_name"] == "林同学"
    assert response.json()["avatar_color"] == "#16A34A"

    me = client.get("/api/v1/auth/me", headers=_auth_headers(token))
    assert me.json()["display_name"] == "林同学"
    assert me.json()["avatar_color"] == "#16A34A"


def test_patch_me_rejects_invalid_color(client: TestClient) -> None:
    register = _register(client)
    token = register.json()["access_token"]

    response = client.patch(
        "/api/v1/auth/me",
        headers=_auth_headers(token),
        json={"avatar_color": "green"},
    )

    assert response.status_code == 400
    assert response.json()["code"] == "VALIDATION_ERROR"


def test_patch_me_requires_token(client: TestClient) -> None:
    response = client.patch("/api/v1/auth/me", json={"display_name": "林同学"})

    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


def test_auth_flows_do_not_log_passwords(client: TestClient, caplog) -> None:
    secret = "super-secret-password"
    with caplog.at_level(logging.DEBUG):
        assert _register(client, password=secret).status_code == 201
        assert _login(client, password=secret).status_code == 200

    assert secret not in caplog.text


def test_register_sets_httponly_session_and_csrf_cookies(client: TestClient) -> None:
    response = _register(client)

    assert response.status_code == 201
    cookies = response.headers.get_list("set-cookie")
    assert any("teamsync_session=" in value and "HttpOnly" in value for value in cookies)
    assert any("teamsync_csrf=" in value and "HttpOnly" not in value for value in cookies)
    assert client.cookies.get("teamsync_session")
    assert client.cookies.get("teamsync_csrf")

    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["username"] == "lin"


def test_cookie_write_requires_csrf_header(client: TestClient) -> None:
    assert _register(client).status_code == 201

    missing = client.post("/api/v1/notifications/read-all")
    assert missing.status_code == 403
    assert missing.json()["code"] == "FORBIDDEN"

    csrf = client.cookies.get("teamsync_csrf")
    assert csrf
    ok = client.post("/api/v1/notifications/read-all", headers={"X-CSRF-Token": csrf})
    assert ok.status_code == 204


def test_bearer_write_does_not_need_csrf(client: TestClient) -> None:
    register = _register(client)
    token = register.json()["access_token"]
    # 清掉 Cookie，确保走 Bearer 分支。
    client.cookies.clear()

    response = client.post(
        "/api/v1/notifications/read-all", headers=_auth_headers(token)
    )
    assert response.status_code == 204


def test_logout_clears_cookies_and_session(client: TestClient) -> None:
    assert _register(client).status_code == 201
    csrf = client.cookies.get("teamsync_csrf")
    assert csrf

    response = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
    assert response.status_code == 204
    assert client.cookies.get("teamsync_session") is None
    assert client.get("/api/v1/auth/me").status_code == 401
