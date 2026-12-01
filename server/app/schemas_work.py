"""P0 活动、任务输入；业务校验在 service 中执行。"""

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class Recurrence(BaseModel):
    frequency: Literal["weekly", "biweekly"]
    count: int | None = None
    until: date | None = None


class EventCreate(BaseModel):
    recurrence: Recurrence | None = None
    title: str
    start_at: datetime
    end_at: datetime
    description: str | None = None
    all_day: bool = False
    location: str | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    visibility: Literal["team", "private"] = "team"
    participant_ids: list[int] = Field(default_factory=list)
    ignore_conflicts: bool = False


class EventPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    scope: Literal["this", "future", "all"] = "this"
    title: str | None = None
    start_at: datetime | None = None
    end_at: datetime | None = None
    description: str | None = None
    all_day: bool | None = None
    location: str | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    visibility: Literal["team", "private"] | None = None
    status: Literal["cancelled"] | None = None
    ignore_conflicts: bool = False


class InviteRequest(BaseModel):
    user_ids: list[int]
    # NOTE-1：给本次被邀请者的备注（仅组织者/Admin 与本人可见），可空。
    note: str | None = Field(default=None, max_length=500)


class RsvpRequest(BaseModel):
    response: Literal["accepted", "declined", "tentative"]
    # NOTE-1：回应时附言（写在自己那条参与者备注上），可空。
    note: str | None = Field(default=None, max_length=500)


class TaskCreate(BaseModel):
    dependency_ids: list[int] = Field(default_factory=list)
    title: str
    description: str | None = None
    assignee_id: int
    due_at: datetime
    priority: Literal["low", "normal", "high"] = "normal"


class TaskPatch(BaseModel):
    dependency_ids: list[int] | None = None
    title: str | None = None
    description: str | None = None
    assignee_id: int | None = None
    due_at: datetime | None = None
    priority: Literal["low", "normal", "high"] | None = None
    status: Literal["todo", "doing", "done"] | None = None


RsvpValue = Literal["pending", "accepted", "declined", "tentative"]
TaskStatus = Literal["todo", "doing", "done"]
TaskPriority = Literal["low", "normal", "high"]


class ParticipantOut(BaseModel):
    user_id: int
    display_name: str
    response: RsvpValue
    is_organizer: bool
    needs_confirmation: bool
    note: str | None = None


class EventOut(BaseModel):
    id: int
    series_id: int | None = None
    original_start: str | None = None
    team_id: int
    title: str
    description: str | None = None
    start_at: str
    end_at: str
    all_day: bool
    location: str | None = None
    color: str
    visibility: Literal["team", "private"]
    status: Literal["confirmed", "cancelled"]
    created_by: int
    updated_at: str
    my_needs_confirmation: bool
    my_response: RsvpValue | None = None
    participants: list[ParticipantOut]
    # 系列操作会附带；普通单个活动不返回，由 response_model_exclude_unset 省略。
    series_count: int | None = None
    affected_count: int | None = None


class EventListOut(BaseModel):
    items: list[EventOut]
    total: int


class ParticipantListOut(BaseModel):
    items: list[ParticipantOut]
    total: int


class TaskOut(BaseModel):
    id: int
    team_id: int
    title: str
    description: str | None = None
    assignee_id: int | None = None
    assignee_name: str | None = None
    dependency_ids: list[int]
    blocked_by: list[int]
    blocked: bool
    dependency_warnings: list[str]
    due_at: str
    priority: TaskPriority
    status: TaskStatus
    overdue: bool
    created_by: int
    completed_at: str | None = None
    waiting_reason: str | None = None
    updated_at: str


class TaskListOut(BaseModel):
    items: list[TaskOut]
    total: int


class NoticeOut(BaseModel):
    id: int
    type: str
    title: str
    body: str | None = None
    payload: dict[str, Any]
    read_at: str | None = None
    created_at: str


class NoticeListOut(BaseModel):
    items: list[NoticeOut]
    total: int
    unread_count: int


class RoleRequest(BaseModel):
    role: Literal["admin", "member"]


# ---------- 忙闲 / 建议 / 依赖图 ----------


class BusyBlockOut(BaseModel):
    start_at: str
    end_at: str
    all_day: bool
    event_id: int | None = None
    title: str | None = None
    visibility: Literal["team", "private"]
    busy: bool


class AvailabilityMemberOut(BaseModel):
    user_id: int
    display_name: str
    blocks: list[BusyBlockOut]


class AvailabilityOut(BaseModel):
    from_: str = Field(validation_alias="from", serialization_alias="from")
    to: str
    members: list[AvailabilityMemberOut]


class WorkingHoursOut(BaseModel):
    start: str
    end: str
    timezone: str


class SuggestionOut(BaseModel):
    start_at: str
    end_at: str
    score: float
    required_free: bool
    available_member_ids: list[int]
    missing_optional_ids: list[int]
    reasons: list[str]


class SuggestionsOut(BaseModel):
    from_: str = Field(validation_alias="from", serialization_alias="from")
    to: str
    duration_minutes: int
    working_hours: WorkingHoursOut
    suggestions: list[SuggestionOut]


class DependencyNodeOut(BaseModel):
    id: int
    title: str
    status: TaskStatus
    dependency_ids: list[int]
    blocked_by: list[int]
    blocked: bool
    dependency_warnings: list[str]


class DependencyEdgeOut(BaseModel):
    from_: int = Field(validation_alias="from", serialization_alias="from")
    to: int


class DependencyGraphOut(BaseModel):
    nodes: list[DependencyNodeOut]
    edges: list[DependencyEdgeOut]
