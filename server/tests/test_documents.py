"""RESOURCE-1：文档生命周期、隔离、版本与边界。"""

import pytest

from app.models import TeamDocument
from app.security import create_access_token


def headers(user):
    return {"Authorization": f"Bearer {create_access_token(user.id, user.username)}"}


@pytest.fixture()
def workspace(user_factory, team_factory, team_member_factory):
    owner, member, another, outsider = [user_factory() for _ in range(4)]
    team = team_factory(owner=owner)
    other = team_factory(owner=outsider)
    team_member_factory(team=team, user=member)
    team_member_factory(team=team, user=another)
    return team, other, owner, member, another, outsider


def test_document_lifecycle_and_member_edit(client, db, workspace):
    team, _, owner, member, another, _ = workspace
    path = f"/api/v1/teams/{team.id}/documents"
    response = client.post(
        path,
        headers=headers(member),
        json={"title": "  会议纪要  ", "content": "# 计划\n\n```py\n  x = 1\n```\n"},
    )
    assert response.status_code == 201, response.text
    doc = response.json()
    assert doc["title"] == "会议纪要" and doc["version"] == 1
    assert doc["content"].endswith("\n")
    assert doc["created_at"].endswith("Z") and doc["can_delete"]
    url = path + f"/{doc['id']}"
    listed = client.get(path, headers=headers(another)).json()
    assert listed["total"] == 1 and "content" not in listed["items"][0]
    assert not listed["items"][0]["can_delete"]
    edited = client.patch(
        url,
        headers=headers(another),
        json={"title": doc["title"], "content": "共同补充", "version": 1},
    )
    assert edited.status_code == 200
    assert edited.json()["updated_by"] == another.id
    assert edited.json()["created_by"] == member.id
    assert edited.json()["version"] == 2
    assert client.delete(url + "?version=2", headers=headers(another)).status_code == 403
    assert client.delete(url + "?version=2", headers=headers(owner)).status_code == 204
    assert client.get(url, headers=headers(owner)).status_code == 404
    assert client.get(path, headers=headers(owner)).json()["total"] == 0
    db.expire_all()
    assert db.get(TeamDocument, doc["id"]).deleted_at is not None


def test_nonmember_and_cross_team_document_are_hidden(client, workspace):
    team, other, owner, member, _, outsider = workspace
    base = f"/api/v1/teams/{team.id}/documents"
    doc = client.post(base, headers=headers(member), json={"title": "团队资料"}).json()
    payload = {"title": "试图覆盖", "content": "x", "version": 1}
    for path, user in [
        (base + f"/{doc['id']}", outsider),
        (f"/api/v1/teams/{other.id}/documents/{doc['id']}", outsider),
    ]:
        for method, extra in [
            ("get", {}),
            ("patch", {"json": payload}),
            ("delete", {"params": {"version": 1}}),
        ]:
            assert getattr(client, method)(path, headers=headers(user), **extra).status_code == 404
    assert client.get(base, headers=headers(outsider)).status_code == 404
    assert client.post(base, headers=headers(outsider), json={"title": "x"}).status_code == 404
    assert client.get(base).status_code == 401
    assert client.get(base + f"/{doc['id']}", headers=headers(owner)).json()["title"] == "团队资料"


def test_version_conflict_preserves_server_copy(client, workspace):
    team, _, owner, member, _, _ = workspace
    base = f"/api/v1/teams/{team.id}/documents"
    doc = client.post(
        base, headers=headers(owner), json={"title": "原稿", "content": "原稿正文"}
    ).json()
    url = base + f"/{doc['id']}"
    first = client.get(url, headers=headers(member)).json()
    winner = client.patch(
        url, headers=headers(owner), json={"title": "新标题", "content": "新正文", "version": 1}
    )
    assert winner.status_code == 200
    stale = client.patch(
        url,
        headers=headers(member),
        json={"title": first["title"], "content": "旧版本覆盖", "version": first["version"]},
    )
    assert stale.status_code == 409 and stale.json()["code"] == "CONFLICT"
    assert client.delete(url + "?version=1", headers=headers(owner)).status_code == 409
    current = client.get(url, headers=headers(member)).json()
    assert current["content"] == "新正文" and current["version"] == 2
    assert (
        client.patch(
            url,
            headers=headers(member),
            json={"title": "合并后的文档", "content": "合并", "version": 2},
        ).status_code
        == 200
    )


def test_search_pagination_and_deleted_filter(client, workspace):
    team, _, owner, _, _, _ = workspace
    base = f"/api/v1/teams/{team.id}/documents"
    for title in ["需求说明", "会议纪要", "100%完成_字面量"]:
        assert client.post(base, headers=headers(owner), json={"title": title}).status_code == 201
    page = client.get(base + "?limit=1&offset=1", headers=headers(owner)).json()
    assert page["total"] == 3 and len(page["items"]) == 1
    assert client.get(base, params={"q": "%"}, headers=headers(owner)).json()["total"] == 1
    assert (
        client.get(base, params={"q": "说明"}, headers=headers(owner)).json()["items"][0]["title"]
        == "需求说明"
    )
    assert client.get(base + "?offset=100", headers=headers(owner)).json()["items"] == []
    for query in ["limit=0", "limit=101", "offset=-1", "q=" + "x" * 101]:
        assert client.get(base + "?" + query, headers=headers(owner)).status_code == 400


@pytest.mark.parametrize(
    "payload,status",
    [
        ({"title": " "}, 422),
        ({"title": "x" * 101}, 422),
        ({"title": "x", "content": "x" * 100001}, 422),
        ({"title": "x", "content": None}, 400),
        ({"title": "x", "team_id": 2}, 400),
    ],
)
def test_document_invalid_payload(client, workspace, payload, status):
    team, _, owner, _, _, _ = workspace
    assert (
        client.post(
            f"/api/v1/teams/{team.id}/documents", headers=headers(owner), json=payload
        ).status_code
        == status
    )


def test_removed_member_and_deleted_team_have_no_access(client, db, workspace):
    from sqlalchemy import select

    from app.models import TeamMember, now_utc

    team, _, owner, member, _, _ = workspace
    base = f"/api/v1/teams/{team.id}/documents"
    doc = client.post(
        base, headers=headers(member), json={"title": "边界", "content": "正文"}
    ).json()
    row = db.scalar(
        select(TeamMember).where(TeamMember.team_id == team.id, TeamMember.user_id == member.id)
    )
    row.status = "left"
    db.commit()
    assert client.get(base + f"/{doc['id']}", headers=headers(member)).status_code == 404
    team.deleted_at = now_utc()
    db.commit()
    assert client.get(base, headers=headers(owner)).status_code == 404
