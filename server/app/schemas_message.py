"""CR-016：沟通相关输入模型；业务校验在 services/messages|announcements。"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

MessageKind = Literal[
    "comment", "note", "requirement", "blocker", "unblock", "handoff", "change_reason"
]
TargetType = Literal["event", "task", "announcement"]


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)
    kind: MessageKind = "comment"
    mention_user_ids: list[int] = Field(default_factory=list)


class AnnouncementCreate(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    body: str = Field(min_length=1, max_length=2000)
    pinned: bool = False
    requires_ack: bool = True
    expires_at: datetime | None = None


class AnnouncementPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=100)
    body: str | None = Field(default=None, min_length=1, max_length=2000)
    pinned: bool | None = None
    requires_ack: bool | None = None
    expires_at: datetime | None = None


class ReadMark(BaseModel):
    target_type: TargetType
    target_id: int


class ParticipantNote(BaseModel):
    """NOTE-1：组织者给某个参与者的备注；空串表示清空。"""

    note: str | None = Field(default=None, max_length=500)


# ---------- 响应模型 ----------


class AuthorOut(BaseModel):
    user_id: int
    display_name: str
    avatar_url: str | None = None


class MessageOut(BaseModel):
    id: int
    target_type: TargetType
    target_id: int
    kind: MessageKind
    body: str
    author: AuthorOut
    mention_user_ids: list[int]
    created_at: str


class MessageListOut(BaseModel):
    items: list[MessageOut]
    has_more: bool
    next_before_id: int | None = None


class AnnouncementBaseOut(BaseModel):
    id: int
    team_id: int
    title: str
    body: str
    pinned: bool
    requires_ack: bool
    acked: bool
    ack_count: int
    member_count: int
    expires_at: str | None = None
    created_at: str
    author: AuthorOut


class AnnouncementOut(AnnouncementBaseOut):
    expired: bool
    can_manage: bool


class AnnouncementListOut(BaseModel):
    items: list[AnnouncementOut]
    total: int
    unacked_count: int


class AnnouncementReceiptOut(BaseModel):
    user_id: int
    display_name: str
    avatar_url: str | None = None
    acked: bool
    acked_at: str | None = None


class AnnouncementReceiptListOut(BaseModel):
    items: list[AnnouncementReceiptOut]
    total: int
    acked_count: int


class InboxItemOut(BaseModel):
    kind: Literal["announcement", "mention", "message"]
    target_type: TargetType
    target_id: int
    team_id: int
    title: str
    preview: str
    created_at: str | None = None
    unread: int | None = None
    announcement: AnnouncementBaseOut | None = None
    message: MessageOut | None = None


class InboxCountsOut(BaseModel):
    announcements: int
    mentions: int
    messages: int


class InboxOut(BaseModel):
    items: list[InboxItemOut]
    total: int
    counts: InboxCountsOut
