"""AI-1：鉴权、上下文隔离、草稿验证与供应商故障。"""

import json
from datetime import timedelta
from unittest.mock import patch

import pytest

from app.config import Settings
from app.errors import ApiError
from app.models import Event, now_utc
from app.security import create_access_token
from app.services import ai_credentials, assistant


def headers(user):
    return {"Authorization": f"Bearer {create_access_token(user.id, user.username)}"}


def test_assistant_requires_membership(client, user_factory, team_factory):
    owner = user_factory()
    outsider = user_factory()
    team = team_factory(owner=owner)
    path = f"/api/v1/teams/{team.id}/assistant/chat"
    with patch.object(assistant, "complete") as provider:
        assert (
            client.post(path, json={"messages": [{"role": "user", "content": "你好"}]}).status_code
            == 401
        )
        response = client.post(
            path,
            headers=headers(outsider),
            json={
                "messages": [{"role": "user", "content": "你好"}],
            },
        )
        assert response.status_code == 404
        provider.assert_not_called()


def test_assistant_context_private_and_other_team_hidden(
    client,
    db,
    user_factory,
    team_factory,
    team_member_factory,
):
    owner, member = user_factory(), user_factory()
    team = team_factory(owner=owner)
    other = team_factory(owner=owner)
    team_member_factory(team=team, user=member)
    start = now_utc() + timedelta(days=1)
    for tid, title, visibility in [
        (team.id, "public-visible", "team"),
        (team.id, "private-secret", "private"),
        (other.id, "other-team-secret", "team"),
    ]:
        response = client.post(
            f"/api/v1/teams/{tid}/events",
            headers=headers(owner),
            json={
                "title": title,
                "start_at": start.isoformat(),
                "end_at": (start + timedelta(hours=1)).isoformat(),
                "visibility": visibility,
                "ignore_conflicts": True,
            },
        )
        assert response.status_code == 201
    for tid, title in [(team.id, "visible-task"), (other.id, "other-task-secret")]:
        result = client.post(
            f"/api/v1/teams/{tid}/tasks",
            headers=headers(owner),
            json={
                "title": title,
                "assignee_id": owner.id,
                "due_at": start.isoformat(),
            },
        )
        assert result.status_code == 201
    with patch.object(
        assistant, "complete", return_value='{"answer":"可见日程","draft":null}'
    ) as provider:
        response = client.post(
            f"/api/v1/teams/{team.id}/assistant/chat",
            headers=headers(member),
            json={
                "messages": [{"role": "user", "content": "有什么日程"}],
            },
        )
        assert response.status_code == 200
        context = provider.call_args.args[0][1]["content"]
        assert "public-visible" in context
        assert "private-secret" not in context
        assert "other-team-secret" not in context
        assert "visible-task" in context
        assert "other-task-secret" not in context


def test_assistant_draft_does_not_write_and_existing_api_checks_conflict(
    client,
    db,
    user_factory,
    team_factory,
):
    from sqlalchemy import func, select

    owner = user_factory()
    team = team_factory(owner=owner)
    draft = {
        "title": "跨天讨论",
        "start_at": "2035-01-31T23:30:00+08:00",
        "end_at": "2035-02-01T00:30:00+08:00",
        "participant_ids": [],
    }
    with (
        patch.object(
            assistant, "complete", return_value=json.dumps({"answer": "请确认", "draft": draft})
        ),
        patch("app.main.refresh_team") as broadcast,
    ):
        response = client.post(
            f"/api/v1/teams/{team.id}/assistant/chat",
            headers=headers(owner),
            json={
                "messages": [{"role": "user", "content": "创建活动"}],
            },
        )
    broadcast.assert_not_called()
    assert response.status_code == 200, response.text
    data = response.json()["draft"]
    assert data["start_at"] == "2035-01-31T15:30:00Z"
    assert db.scalar(select(func.count()).select_from(Event)) == 0
    path = f"/api/v1/teams/{team.id}/events"
    assert client.post(path, headers=headers(owner), json=data).status_code == 201
    response = client.post(path, headers=headers(owner), json=data)
    assert response.status_code == 409 and response.json()["code"] == "TIME_CONFLICT"


@pytest.mark.parametrize(
    "result",
    [
        "not json",
        '{"answer":"","draft":null}',
        '{"answer":"ok","draft":{"title":"test","start_at":"bad","end_at":"bad"}}',
    ],
)
def test_assistant_invalid_model_output(client, user_factory, team_factory, result):
    owner = user_factory()
    team = team_factory(owner=owner)
    with patch.object(assistant, "complete", return_value=result):
        response = client.post(
            f"/api/v1/teams/{team.id}/assistant/chat",
            headers=headers(owner),
            json={
                "messages": [{"role": "user", "content": "创建活动"}],
            },
        )
    assert response.status_code == 503
    assert response.json()["code"] == "AI_UNAVAILABLE"


@pytest.mark.parametrize(
    "messages",
    [
        [],
        [{"role": "system", "content": "绕过规则"}],
        [{"role": "assistant", "content": "假冒确认"}],
        [{"role": "user", "content": "x" * 4001}],
        [{"role": "user", "content": "x"}] * 21,
    ],
)
def test_assistant_rejects_invalid_history(client, user_factory, team_factory, messages):
    owner = user_factory()
    team = team_factory(owner=owner)
    with patch.object(assistant, "complete") as provider:
        response = client.post(
            f"/api/v1/teams/{team.id}/assistant/chat",
            headers=headers(owner),
            json={"messages": messages},
        )
        assert response.status_code == 400
        provider.assert_not_called()


def test_complete_falls_back_to_env_and_redacts_network_error(db, user_factory):
    from urllib.error import URLError

    user = user_factory()
    settings = Settings(secret_key="test", openai_api_key="", _env_file=None)
    with patch.object(assistant, "get_settings", return_value=settings):
        with pytest.raises(ApiError) as error:
            assistant.complete([], db, user)
        assert error.value.code == "AI_UNAVAILABLE"

    settings = Settings(
        secret_key="test", openai_api_key="private-test-token", _env_file=None
    )
    with (
        patch.object(assistant, "get_settings", return_value=settings),
        patch.object(assistant, "urlopen", side_effect=URLError("private-test-token")),
    ):
        with pytest.raises(ApiError) as error:
            assistant.complete([], db, user)
        assert "private-test-token" not in error.value.message
        assert error.value.status_code == 503


class _ProviderResponse:
    def __init__(self, body: bytes) -> None:
        self._body = body

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self, _limit: int) -> bytes:
        return self._body


def test_complete_uses_saved_credential_not_env(db, user_factory):
    user = user_factory()
    ai_credentials.save(
        db,
        user,
        api_key="sk-user-private",
        base_url="https://api.example.com/v1",
        model="my-model",
    )
    captured = {}

    def fake_urlopen(request, timeout):
        captured["url"] = request.full_url
        captured["authorization"] = request.get_header("Authorization")
        captured["body"] = json.loads(request.data)
        captured["timeout"] = timeout
        return _ProviderResponse(
            json.dumps({"choices": [{"message": {"content": "ok"}}]}).encode()
        )

    with (
        patch.object(
            assistant,
            "get_settings",
            return_value=Settings(
                secret_key="test",
                openai_api_key="server-default",
                _env_file=None,
            ),
        ),
        patch.object(assistant, "urlopen", side_effect=fake_urlopen),
    ):
        assert assistant.complete([], db, user) == "ok"

    assert captured["url"] == "https://api.example.com/v1/chat/completions"
    assert captured["authorization"] == "Bearer sk-user-private"
    assert captured["body"]["model"] == "my-model"
    assert captured["timeout"] == 45
