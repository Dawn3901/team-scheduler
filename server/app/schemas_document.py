"""RESOURCE-1/2：团队文档输入，业务长度校验在 service。"""

from pydantic import BaseModel, ConfigDict, Field


class DocumentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str
    content: str = ""
    # RESOURCE-2：markdown（默认）或 spreadsheet；file 只能通过上传接口创建。
    kind: str = "markdown"


class DocumentUpdate(DocumentCreate):
    version: int = Field(ge=1)
