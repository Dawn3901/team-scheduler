"""个人日历（CR-002 / CAL-9）输入模型；业务校验在 services/personal.py。"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas_work import Recurrence, RsvpValue, TaskPriority, TaskStatus


class PersonalEventCreate(BaseModel):
    title: str
    description: str | None = None
    start_at: datetime
    end_at: datetime
    all_day: bool = False
    location: str | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    share_busy: bool = True
    # CR-024：与团队重复活动同口径；省略时创建单个事件。
    recurrence: Recurrence | None = None


class PersonalEventOut(BaseModel):
    id: int
    series_id: int | None = None
    original_start: str | None = None
    series_count: int | None = None
    affected_count: int | None = None
    title: str
    description: str | None = None
    start_at: str
    end_at: str
    all_day: bool
    location: str | None = None
    color: str | None = None
    share_busy: bool
    updated_at: str


class PersonalEventListOut(BaseModel):
    items: list[PersonalEventOut]
    total: int


class PersonalEventPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    scope: Literal["this", "future", "all"] = "this"
    title: str | None = None
    description: str | None = None
    start_at: datetime | None = None
    end_at: datetime | None = None
    all_day: bool | None = None
    location: str | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    share_busy: bool | None = None


# ---------- 跨团队只读投影 / 聚合议程 ----------


class TeamEventOut(BaseModel):
    id: int
    team_id: int
    team_name: str
    title: str
    start_at: str
    end_at: str
    all_day: bool
    location: str | None = None
    visibility: Literal["team", "private"]
    my_response: RsvpValue
    needs_confirmation: bool
    local_date: str
    start_key: str
    end_key: str


class TeamEventFeedOut(BaseModel):
    attending: list[TeamEventOut]
    invites: list[TeamEventOut]


class PersonalTaskOut(BaseModel):
    id: int
    team_id: int
    team_name: str
    title: str
    status: TaskStatus
    priority: TaskPriority
    due_at: str
    overdue: bool


class PersonalTaskFeedOut(BaseModel):
    overdue: list[PersonalTaskOut]
    upcoming: list[PersonalTaskOut]


class AgendaEventOut(BaseModel):
    id: str
    source_id: int
    kind: Literal["personal", "team_event"]
    title: str
    start_at: str
    end_at: str
    all_day: bool
    location: str | None = None
    team_id: int | None = None
    team_name: str | None = None
    my_response: RsvpValue | None = None
    needs_confirmation: bool
    status: str


class AgendaOut(BaseModel):
    from_: str = Field(validation_alias="from", serialization_alias="from")
    to: str
    events: list[AgendaEventOut]
    tasks: list[PersonalTaskOut]
