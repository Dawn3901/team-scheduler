"""CR-002 / CAL-9：个人日历 CRUD、范围校验与团队忙闲合并（仅 owner 可见详情）。"""

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.constants import (
    DESCRIPTION_MAX,
    PERSONAL_LOCATION_MAX,
    RANGE_MAX_DAYS,
    TITLE_MAX,
)
from app.errors import ApiError
from app.models import PersonalEvent, PersonalEventSeries, TeamMember, User, now_utc
from app.schemas_personal import PersonalEventCreate, PersonalEventPatch
from app.services.transactions import serialized_write
from app.services.work import aware_input, text_value, timestamp, validate_range

MAX_RANGE_DAYS = RANGE_MAX_DAYS  # 兼容既有 router 导入


def get_owned(db: Session, event_id: int, user: User) -> PersonalEvent:
    """他人 id 与不存在一律 404，避免用 403 枚举他人个人事件。"""
    event = db.get(PersonalEvent, event_id)
    if event is None or event.deleted_at is not None or event.user_id != user.id:
        raise ApiError(404, "NOT_FOUND", "资源不存在")
    return event


def event_out(
    event: PersonalEvent,
    *,
    series_count: int | None = None,
    affected_count: int | None = None,
) -> dict:
    data = {
        "id": event.id,
        "series_id": event.series_id,
        "original_start": timestamp(event.original_start),
        "title": event.title,
        "description": event.description,
        "start_at": timestamp(event.start_at),
        "end_at": timestamp(event.end_at),
        "all_day": bool(event.all_day),
        "location": event.location,
        "color": event.color,
        "share_busy": bool(event.share_busy),
        "updated_at": timestamp(event.updated_at),
    }
    # 只有系列创建/批量编辑才下发计数，普通事件保持既有响应字段不变。
    if series_count is not None:
        data["series_count"] = series_count
    if affected_count is not None:
        data["affected_count"] = affected_count
    return data


def list_range(db: Session, user: User, start: datetime, end: datetime) -> list[PersonalEvent]:
    start, end = validate_range(start, end, MAX_RANGE_DAYS)
    return list(
        db.scalars(
            select(PersonalEvent)
            .where(
                PersonalEvent.user_id == user.id,
                PersonalEvent.deleted_at.is_(None),
                PersonalEvent.start_at < end,
                PersonalEvent.end_at > start,
            )
            .order_by(PersonalEvent.start_at, PersonalEvent.id)
        )
    )


def _as_utc(value: datetime) -> datetime:
    """SQLite 读回的是 naive UTC；请求体里的 naive 时间仍由 aware_input 拒绝。"""
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _validate_times(
    start: datetime,
    end: datetime,
    all_day: bool,
    user: User,
) -> tuple[datetime, datetime]:
    start, end = aware_input(start), aware_input(end)
    if end <= start:
        raise ApiError(422, "INVALID_TIME_RANGE", "结束时间必须晚于开始时间")
    if all_day:
        zone = _user_zone(user)
        local_start = start.astimezone(zone)
        local_end = end.astimezone(zone)
        if (
            local_start.time() != datetime.min.time()
            or local_end.time() != datetime.min.time()
            or local_end <= local_start
        ):
            raise ApiError(
                422,
                "INVALID_TIME_RANGE",
                "全天事件需按用户时区从 00:00 到次日 00:00",
            )
    if end - start > timedelta(days=366):
        raise ApiError(422, "INVALID_TIME_RANGE", "单个事件跨度不能超过 366 天")
    return start, end


def _user_zone(user: User) -> ZoneInfo:
    try:
        return ZoneInfo(user.timezone or "Asia/Shanghai")
    except Exception:  # noqa: BLE001 - 时区数据异常时回退默认，不阻断保存
        return ZoneInfo("Asia/Shanghai")


def _wall_to_utc(value: datetime, zone: ZoneInfo) -> datetime:
    """把用户时区的墙上时间转成 UTC；与团队重复活动同一口径。

    DST 缺失/歧义时拒绝，避免同一实例落到两个不同的绝对时间。
    """
    wall = value.replace(tzinfo=None)
    first = wall.replace(tzinfo=zone, fold=0).astimezone(UTC)
    second = wall.replace(tzinfo=zone, fold=1).astimezone(UTC)
    valid = [t for t in (first, second) if t.astimezone(zone).replace(tzinfo=None) == wall]
    if not valid or (first != second and len(set(valid)) > 1):
        raise ApiError(422, "INVALID_RECURRENCE", "重复时段遇到夏令时缺失或歧义，请调整钟点")
    return valid[0]


def _recurrence_plan(
    payload: PersonalEventCreate, user: User
) -> tuple[ZoneInfo, datetime, datetime, int, int]:
    rule = payload.recurrence
    assert rule is not None
    if (rule.count is None) == (rule.until is None) or (
        rule.count is not None and not 1 <= rule.count <= 52
    ):
        raise ApiError(422, "INVALID_RECURRENCE", "次数1–52或结束日期二选一")
    zone = _user_zone(user)
    start = aware_input(payload.start_at).astimezone(zone).replace(tzinfo=None)
    end = aware_input(payload.end_at).astimezone(zone).replace(tzinfo=None)
    if rule.until and (
        rule.until < start.date() or rule.until > (start + timedelta(days=365)).date()
    ):
        raise ApiError(422, "INVALID_RECURRENCE", "结束日期应在开始日至一年内")
    step = 7 if rule.frequency == "weekly" else 14
    count = rule.count or ((rule.until - start.date()).days // step + 1)
    if count > 52 or (count - 1) * step > 365:
        raise ApiError(422, "INVALID_RECURRENCE", "最多52次且跨度不超过一年")
    return zone, start, end, step, count


def _create_single(
    db: Session,
    user: User,
    payload: PersonalEventCreate,
    *,
    commit: bool = True,
) -> PersonalEvent:
    start, end = _validate_times(payload.start_at, payload.end_at, payload.all_day, user)
    event = PersonalEvent(
        user_id=user.id,
        title=text_value(payload.title, TITLE_MAX, required=True),
        description=text_value(payload.description, DESCRIPTION_MAX),
        start_at=start,
        end_at=end,
        all_day=payload.all_day,
        location=text_value(payload.location, PERSONAL_LOCATION_MAX),
        color=payload.color,
        share_busy=payload.share_busy,
        created_at=now_utc(),
        updated_at=now_utc(),
    )
    db.add(event)
    if commit:
        db.commit()
        db.refresh(event)
    else:
        db.flush()
    return event


@serialized_write
def create(
    db: Session, user: User, payload: PersonalEventCreate
) -> tuple[PersonalEvent, int | None]:
    """CR-024：与团队活动一致的 weekly/biweekly 有界物化系列。"""
    if payload.recurrence is None:
        return _create_single(db, user, payload), None
    zone, start, end, step, count = _recurrence_plan(payload, user)
    series = PersonalEventSeries(
        user_id=user.id,
        frequency=payload.recurrence.frequency,
        interval_weeks=step // 7,
        count=count,
        until=payload.recurrence.until,
        timezone=str(zone),
        created_at=now_utc(),
        updated_at=now_utc(),
    )
    try:
        db.add(series)
        db.flush()
        created: list[PersonalEvent] = []
        for index in range(count):
            data = payload.model_dump(exclude={"recurrence"})
            data["start_at"] = _wall_to_utc(start + timedelta(days=index * step), zone)
            data["end_at"] = _wall_to_utc(end + timedelta(days=index * step), zone)
            event = _create_single(db, user, PersonalEventCreate(**data), commit=False)
            event.series_id = series.id
            event.original_start = event.start_at
            created.append(event)
        db.commit()
        db.refresh(created[0])
        return created[0], count
    except Exception:
        db.rollback()
        raise


def _series_targets(
    db: Session, event: PersonalEvent, user: User, scope: str
) -> list[PersonalEvent]:
    if event.series_id is None:
        raise ApiError(422, "INVALID_RECURRENCE", "此事件不属于重复系列")
    query = select(PersonalEvent).where(
        PersonalEvent.user_id == user.id,
        PersonalEvent.series_id == event.series_id,
        PersonalEvent.deleted_at.is_(None),
        PersonalEvent.start_at > now_utc(),
    )
    if scope == "future":
        query = query.where(
            PersonalEvent.original_start >= (event.original_start or event.start_at)
        )
    return list(db.scalars(query.order_by(PersonalEvent.start_at)))


def _apply_changes(
    event: PersonalEvent, user: User, data: dict
) -> None:
    start = data.get("start_at", event.start_at)
    end = data.get("end_at", event.end_at)
    all_day = data.get("all_day", event.all_day)
    if start is None or end is None or all_day is None:
        raise ApiError(400, "VALIDATION_ERROR", "必填字段不能为 null")
    start, end = _validate_times(_as_utc(start), _as_utc(end), bool(all_day), user)
    event.start_at, event.end_at, event.all_day = start, end, bool(all_day)
    if "title" in data:
        event.title = text_value(data["title"], TITLE_MAX, required=True)
    if "description" in data:
        event.description = text_value(data["description"], DESCRIPTION_MAX)
    if "location" in data:
        event.location = text_value(data["location"], PERSONAL_LOCATION_MAX)
    if "color" in data:
        event.color = data["color"]
    if "share_busy" in data:
        event.share_busy = bool(data["share_busy"])
    event.updated_at = now_utc()


@serialized_write
def patch(
    db: Session, event: PersonalEvent, user: User, payload: PersonalEventPatch
) -> tuple[PersonalEvent, int | None]:
    changes = payload.model_dump(exclude_unset=True, exclude={"scope"})
    if payload.scope == "this" or event.series_id is None:
        if payload.scope != "this" and event.series_id is None:
            raise ApiError(422, "INVALID_RECURRENCE", "此事件不属于重复系列")
        _apply_changes(event, user, changes)
        db.commit()
        db.refresh(event)
        return event, None

    selected = _series_targets(db, event, user, payload.scope)
    if not selected:
        raise ApiError(409, "EVENT_ENDED", "没有可修改的未来实例")
    zone = _user_zone(user)
    # 以“当前实例”的墙上时间差，把开始/结束时间平移到系列中的其他实例。
    base_start = _as_utc(event.start_at).astimezone(zone).replace(tzinfo=None)
    base_end = _as_utc(event.end_at).astimezone(zone).replace(tzinfo=None)
    for item in selected:
        data = dict(changes)
        for key, base in (("start_at", base_start), ("end_at", base_end)):
            if key in changes:
                if changes[key] is None:
                    raise ApiError(400, "VALIDATION_ERROR", "时间不能为空")
                target = aware_input(changes[key]).astimezone(zone).replace(tzinfo=None)
                delta = target - base
                wall = _as_utc(getattr(item, key)).astimezone(zone).replace(tzinfo=None) + delta
                data[key] = _wall_to_utc(wall, zone)
        _apply_changes(item, user, data)
    series = db.get(PersonalEventSeries, event.series_id)
    if series is not None:
        series.updated_at = now_utc()
    db.commit()
    db.refresh(event)
    return event, len(selected)


@serialized_write
def delete(db: Session, event: PersonalEvent, user: User, scope: str = "this") -> None:
    if scope == "this" or event.series_id is None:
        if scope != "this" and event.series_id is None:
            raise ApiError(422, "INVALID_RECURRENCE", "此事件不属于重复系列")
        event.deleted_at = now_utc()
        event.updated_at = now_utc()
        db.commit()
        return

    selected = _series_targets(db, event, user, scope)
    if not selected:
        raise ApiError(409, "EVENT_ENDED", "没有可删除的未来实例")
    for item in selected:
        item.deleted_at = now_utc()
        item.updated_at = now_utc()
    series = db.get(PersonalEventSeries, event.series_id)
    if series is not None:
        series.updated_at = now_utc()
    db.commit()


def team_busy_blocks(
    db: Session, team_id: int, user_ids: set[int], start: datetime, end: datetime
) -> dict[int, list[dict]]:
    """团队忙闲合并：只取 share_busy、未删除、且用户是该团队活跃成员的个人事件。

    隐私：只返回时间段与 busy=true，event_id/title/地点/描述一律不下发。
    """
    if not user_ids:
        return {}
    team_members = set(
        db.scalars(
            select(TeamMember.user_id).where(
                TeamMember.team_id == team_id, TeamMember.status == "active"
            )
        )
    )
    ids = user_ids & team_members
    if not ids:
        return {}
    rows = db.scalars(
        select(PersonalEvent)
        .where(
            PersonalEvent.user_id.in_(ids),
            PersonalEvent.share_busy.is_(True),
            PersonalEvent.deleted_at.is_(None),
            PersonalEvent.start_at < end,
            PersonalEvent.end_at > start,
        )
        .order_by(PersonalEvent.start_at, PersonalEvent.id)
    )
    result: dict[int, list[dict]] = {uid: [] for uid in ids}
    for row in rows:
        result[row.user_id].append(
            {
                "start_at": timestamp(row.start_at),
                "end_at": timestamp(row.end_at),
                "all_day": bool(row.all_day),
                "event_id": None,
                "title": None,
                "visibility": "private",
                "busy": True,
            }
        )
    return result


__all__ = [
    "create",
    "delete",
    "event_out",
    "get_owned",
    "list_range",
    "patch",
    "team_busy_blocks",
]
