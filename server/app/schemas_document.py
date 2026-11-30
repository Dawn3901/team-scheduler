"""RESOURCE-1/2：团队文档输入，业务长度校验在 service。"""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class DocumentFileOut(BaseModel):
    filename: str
    mime: str
    size: int
    inline: bool


class DocumentOut(BaseModel):
    id: int
    team_id: int
    kind: Literal["markdown", "spreadsheet", "file"]
    title: str
    excerpt: str
    content: str | None = None
    created_by: int
    updated_by: int
    creator_name: str
    editor_name: str
    version: int
    created_at: str
    updated_at: str
    can_delete: bool
    file: DocumentFileOut | None = None


class DocumentListOut(BaseModel):
    items: list[DocumentOut]
    total: int


class DocumentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str
    content: str = ""
    # RESOURCE-2：markdown（默认）或 spreadsheet；file 只能通过上传接口创建。
    kind: str = "markdown"


class DocumentUpdate(DocumentCreate):
    version: int = Field(ge=1)
