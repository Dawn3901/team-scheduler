"""CR-024：个人重复事件的物化、范围编辑/删除与隔离。"""

from datetime import UTC, datetime, timedelta

import pytest

from app.security import create_access_token


@pytest.fixture()
def people(client, user_factory, team_factory, team_member_factory):
    owner = user_factory(username="owner")
    mate = user_factory(username="mate")
    team = team_factory(owner=owner)
    team_member_factory(team=team, user=mate)

    def headers(user):
        return {"Authorization": f"Bearer {create_access_token(user.id, user.username)}"}

    return team, owner, mate, headers


def payload(**changes):
    start = datetime(2027, 3, 1, 1, 0, tzinfo=UTC)
    return {
        "title": "晨会",
        "start_at": start.isoformat(),
        "end_at": (start + timedelta(hours=1)).isoformat(),
        # 2027-03-01 是周一，按 Asia/Shanghai 是 09:00。
        "recurrence": {"frequency": "weekly", "count": 3},
        **changes,
    }


def listed(client, headers, start="2027-02-28T00:00:00Z", end="2027-03-25T00:00:00Z"):
    response = client.get(
        "/api/v1/me/calendar",
        params={"from": start, "to": end},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    return response.json()


def test_weekly_count_materializes_instances(client, people):
    team, owner, mate, headers = people
    created = client.post("/api/v1/me/events", json=payload(), headers=headers(owner))
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["series_id"]
    assert body["series_count"] == 3
    assert body["original_start"] == "2027-03-01T01:00:00Z"

    items = listed(client, headers(owner))["items"]
    assert [item["start_at"] for item in items] == [
        "2027-03-01T01:00:00Z",
        "2027-03-08T01:00:00Z",
        "2027-03-15T01:00:00Z",
    ]
    assert {item["series_id"] for item in items} == {body["series_id"]}
    assert {item["title"] for item in items} == {"晨会"}


def test_until_is_alternative_and_validation_rejects_bad_rules(client, people):
    team, owner, mate, headers = people
    until = payload(recurrence={"frequency": "weekly", "until": "2027-03-15"})
    created = client.post("/api/v1/me/events", json=until, headers=headers(owner))
    assert created.status_code == 201, created.text
    assert created.json()["series_count"] == 3

    both = client.post(
        "/api/v1/me/events",
        json=payload(recurrence={"frequency": "weekly", "count": 2, "until": "2027-03-15"}),
        headers=headers(owner),
    )
    assert both.status_code == 422
    assert both.json()["code"] == "INVALID_RECURRENCE"

    too_many = client.post(
        "/api/v1/me/events",
        json=payload(recurrence={"frequency": "weekly", "count": 53}),
        headers=headers(owner),
    )
    assert too_many.status_code == 422
    assert too_many.json()["code"] == "INVALID_RECURRENCE"

    before_start = client.post(
        "/api/v1/me/events",
        json=payload(recurrence={"frequency": "weekly", "until": "2027-02-01"}),
        headers=headers(owner),
    )
    assert before_start.status_code == 422
    assert before_start.json()["code"] == "INVALID_RECURRENCE"


def test_future_scope_shifts_time_and_keeps_past_instances(client, people):
    team, owner, mate, headers = people
    created = client.post("/api/v1/me/events", json=payload(), headers=headers(owner))
    assert created.status_code == 201, created.text
    items = listed(client, headers(owner))["items"]
    second = items[1]
    moved_start = datetime(2027, 3, 8, 2, 0, tzinfo=UTC)
    moved_end = moved_start + timedelta(hours=1)

    patched = client.patch(
        f"/api/v1/me/events/{second['id']}",
        json={
            "scope": "future",
            "title": "改期晨会",
            "start_at": moved_start.isoformat(),
            "end_at": moved_end.isoformat(),
        },
        headers=headers(owner),
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["affected_count"] == 2

    after = listed(client, headers(owner))["items"]
    assert after[0]["title"] == "晨会"
    assert after[0]["start_at"] == "2027-03-01T01:00:00Z"
    assert after[1]["title"] == "改期晨会"
    assert after[1]["start_at"] == "2027-03-08T02:00:00Z"
    assert after[2]["title"] == "改期晨会"
    assert after[2]["start_at"] == "2027-03-15T02:00:00Z"


def test_delete_future_keeps_earlier_instances(client, people):
    team, owner, mate, headers = people
    created = client.post("/api/v1/me/events", json=payload(), headers=headers(owner))
    assert created.status_code == 201, created.text
    items = listed(client, headers(owner))["items"]
    second = items[1]

    deleted = client.delete(
        f"/api/v1/me/events/{second['id']}?scope=future", headers=headers(owner)
    )
    assert deleted.status_code == 204, deleted.text
    remaining = listed(client, headers(owner))["items"]
    assert [item["start_at"] for item in remaining] == ["2027-03-01T01:00:00Z"]


def test_other_users_cannot_read_or_mutate_series(client, people):
    team, owner, mate, headers = people
    created = client.post("/api/v1/me/events", json=payload(), headers=headers(owner))
    assert created.status_code == 201, created.text
    event_id = created.json()["id"]

    assert listed(client, headers(mate))["total"] == 0
    assert (
        client.patch(
            f"/api/v1/me/events/{event_id}",
            json={"scope": "all", "title": "偷改"},
            headers=headers(mate),
        ).status_code
        == 404
    )
    assert (
        client.delete(f"/api/v1/me/events/{event_id}?scope=all", headers=headers(mate)).status_code
        == 404
    )


def test_all_day_series_stays_in_user_timezone(client, people):
    team, owner, mate, headers = people
    # Asia/Shanghai 2027-03-03 00:00 → 2027-03-02T16:00:00Z。
    start = datetime(2027, 3, 2, 16, 0, tzinfo=UTC)
    created = client.post(
        "/api/v1/me/events",
        json={
            "title": "全天排练",
            "start_at": start.isoformat(),
            "end_at": (start + timedelta(days=1)).isoformat(),
            "all_day": True,
            "recurrence": {"frequency": "biweekly", "count": 2},
        },
        headers=headers(owner),
    )
    assert created.status_code == 201, created.text
    assert created.json()["all_day"] is True
    assert created.json()["series_count"] == 2

    items = listed(client, headers(owner), "2027-03-01T00:00:00Z", "2027-03-20T00:00:00Z")["items"]
    assert [item["start_at"] for item in items] == [
        "2027-03-02T16:00:00Z",
        "2027-03-16T16:00:00Z",
    ]
    assert all(item["all_day"] for item in items)


def test_series_instances_merge_into_team_busy_blocks(client, people):
    team, owner, mate, headers = people
    created = client.post("/api/v1/me/events", json=payload(), headers=headers(owner))
    assert created.status_code == 201, created.text

    availability = client.get(
        f"/api/v1/teams/{team.id}/availability",
        params={"from": "2027-03-01T00:00:00Z", "to": "2027-03-16T00:00:00Z"},
        headers=headers(mate),
    )
    assert availability.status_code == 200, availability.text
    blocks = [
        block
        for member in availability.json()["members"]
        if member["user_id"] == owner.id
        for block in member["blocks"]
    ]
    assert len(blocks) == 3
    assert all(block["event_id"] is None and block["title"] is None for block in blocks)
