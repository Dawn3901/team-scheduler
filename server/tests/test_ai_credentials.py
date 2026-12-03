"""CR-022：AI 凭证库只写、脱敏、加密与按用户限流。"""

from unittest.mock import patch

from sqlalchemy import select

from app.models import AiCredential
from app.security import create_access_token
from app.services import assistant


def headers(user):
    return {"Authorization": f"Bearer {create_access_token(user.id, user.username)}"}


def test_put_get_delete_masks_and_encrypts(client, db, user_factory):
    user = user_factory()
    response = client.put(
        "/api/v1/me/ai-credentials",
        headers=headers(user),
        json={
            "api_key": "sk-live-secret-1234",
            "base_url": "https://api.example.com/v1",
            "model": "my-model",
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body == {
        "configured": True,
        "last4": "1234",
        "base_url": "https://api.example.com/v1",
        "model": "my-model",
        "updated_at": body["updated_at"],
        "key_version": 1,
    }
    assert "api_key" not in body
    assert "sk-live-secret-1234" not in response.text

    record = db.scalar(select(AiCredential).where(AiCredential.user_id == user.id))
    assert record is not None
    assert b"sk-live" not in record.key_ciphertext
    assert record.key_last4 == "1234"

    get_response = client.get("/api/v1/me/ai-credentials", headers=headers(user))
    assert get_response.status_code == 200
    assert get_response.json()["last4"] == "1234"
    assert "sk-live-secret-1234" not in get_response.text

    deleted = client.delete("/api/v1/me/ai-credentials", headers=headers(user))
    assert deleted.status_code == 204
    status = client.get("/api/v1/me/ai-credentials", headers=headers(user)).json()
    assert status["configured"] is False


def test_credentials_are_per_user(client, user_factory):
    owner, other = user_factory(), user_factory()
    assert (
        client.put(
            "/api/v1/me/ai-credentials",
            headers=headers(owner),
            json={
                "api_key": "sk-owner-9999",
                "base_url": "https://api.example.com",
                "model": "owner-model",
            },
        ).status_code
        == 200
    )
    other_status = client.get("/api/v1/me/ai-credentials", headers=headers(other)).json()
    assert other_status["configured"] is False
    assert "9999" not in str(other_status)


def test_rejects_unsafe_base_url_and_bad_key(client, user_factory):
    user = user_factory()
    for payload in [
        {"api_key": "sk-x", "base_url": "http://api.example.com", "model": "m"},
        {"api_key": "sk-x", "base_url": "https://127.0.0.1", "model": "m"},
        {"api_key": "", "base_url": "https://api.example.com", "model": "m"},
        {"api_key": "sk-x", "base_url": "https://api.example.com", "model": ""},
    ]:
        response = client.put("/api/v1/me/ai-credentials", headers=headers(user), json=payload)
        assert response.status_code in (400, 422)
    status = client.get("/api/v1/me/ai-credentials", headers=headers(user)).json()
    assert status["configured"] is False


def test_chat_no_longer_accepts_provider_key(client, user_factory, team_factory):
    owner = user_factory()
    team = team_factory(owner=owner)
    with patch.object(assistant, "urlopen") as network:
        response = client.post(
            f"/api/v1/teams/{team.id}/assistant/chat",
            headers=headers(owner),
            json={
                "messages": [{"role": "user", "content": "你好"}],
                "provider": {
                    "api_key": "sk-inline",
                    "base_url": "https://api.example.com",
                    "model": "m",
                },
            },
        )
    assert response.status_code in (400, 422)
    network.assert_not_called()


def test_chat_rate_limit_per_user(client, user_factory, team_factory, monkeypatch):
    from app.config import get_settings

    owner = user_factory()
    team = team_factory(owner=owner)
    monkeypatch.setattr(get_settings(), "ai_rate_per_minute", 1)
    monkeypatch.setattr(get_settings(), "ai_daily_quota", 10)
    with patch.object(assistant, "complete", return_value='{"answer":"ok","draft":null}'):
        first = client.post(
            f"/api/v1/teams/{team.id}/assistant/chat",
            headers=headers(owner),
            json={"messages": [{"role": "user", "content": "你好"}]},
        )
        second = client.post(
            f"/api/v1/teams/{team.id}/assistant/chat",
            headers=headers(owner),
            json={"messages": [{"role": "user", "content": "再来"}]},
        )
    assert first.status_code == 200
    assert second.status_code == 429
    assert second.json()["code"] == "RATE_LIMITED"


def test_missing_master_key_blocks_saving(client, user_factory, monkeypatch):

    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "ai_credential_key", None)
    user = user_factory()
    response = client.put(
        "/api/v1/me/ai-credentials",
        headers=headers(user),
        json={"api_key": "sk-x", "base_url": "https://api.example.com", "model": "m"},
    )
    assert response.status_code == 503
    assert response.json()["code"] == "AI_UNAVAILABLE"


def test_key_rotation_reencrypts_on_read(db, user_factory, monkeypatch):
    import base64

    from pydantic import SecretStr

    from app.config import get_settings
    from app.services import ai_credentials

    user = user_factory()
    ai_credentials.save(
        db, user, api_key="sk-rotate-me", base_url="https://api.example.com", model="m"
    )
    old_key = get_settings().ai_credential_key
    new_key = SecretStr(base64.b64encode(b"n" * 32).decode())
    monkeypatch.setattr(get_settings(), "ai_credential_key", new_key)
    monkeypatch.setattr(get_settings(), "ai_credential_key_previous", old_key)
    monkeypatch.setattr(get_settings(), "ai_credential_key_version", 2)

    credential = ai_credentials.chat_credential(db, user)
    assert credential is not None
    assert credential.api_key == "sk-rotate-me"
    record = db.scalar(select(AiCredential).where(AiCredential.user_id == user.id))
    assert record is not None
    assert record.key_version == 2
