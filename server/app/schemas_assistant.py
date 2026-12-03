"""AI 凭证的写入/状态模型；Key 只进不出。"""

from pydantic import BaseModel, ConfigDict, Field, SecretStr


class AiCredentialIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    api_key: SecretStr = Field(min_length=1, max_length=512)
    base_url: str = Field(min_length=1, max_length=500)
    model: str = Field(min_length=1, max_length=100)


class AiCredentialStatusOut(BaseModel):
    configured: bool
    last4: str | None = None
    base_url: str | None = None
    model: str | None = None
    updated_at: str | None = None
    key_version: int | None = None
