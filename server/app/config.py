"""应用配置。

环境变量优先，其次读取仓库根目录的 .env。
"""

from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr, ValidationError, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url

# server/app/config.py -> 仓库根目录 / server 目录
ROOT_DIR = Path(__file__).resolve().parents[2]
SERVER_DIR = Path(__file__).resolve().parents[1]


def resolve_database_url(raw: str) -> str:
    """把相对 SQLite 路径固定到 server/，避免随启动目录生成第二个库。"""
    url = make_url(raw)
    if not url.drivername.startswith("sqlite"):
        return raw

    database = url.database
    if not database or database == ":memory:":
        return raw

    path = Path(database)
    if path.is_absolute():
        return raw

    absolute = (SERVER_DIR / path).resolve()
    return url.set(database=absolute.as_posix()).render_as_string(hide_password=False)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ROOT_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    openai_api_key: SecretStr | None = None
    openai_base_url: str = "https://api.deepseek.com"
    openai_model: str = "deepseek-chat"

    # AI 凭证库：AES-GCM 主密钥只从环境变量读取，不写数据库。
    # base64 编码的 32 字节；previous 用于轮换期间解密旧记录。
    ai_credential_key: SecretStr | None = None
    ai_credential_key_previous: SecretStr | None = None
    ai_credential_key_version: int = 1
    # AI 调用限流：每用户每分钟次数 + 每日额度（单进程内存计数）。
    ai_rate_per_minute: int = 10
    ai_daily_quota: int = 200
    # Cookie 认证：生产启用 HTTPS 时设为 1。
    cookie_secure: bool = False

    app_name: str = "TeamSync"
    api_v1_prefix: str = "/api/v1"
    secret_key: str
    database_url: str = "sqlite:///./data/teamsync.db"
    cors_origins: str = "http://localhost:5173"
    team_timezone: str = "Asia/Shanghai"
    access_token_expire_days: int = 7
    log_level: str = "INFO"
    # AUTH-7：仅当服务在可信反向代理之后才读 X-Forwarded-For 作为客户端 IP；
    # 直连/局域网部署保持 False，避免客户端伪造 IP 绕过登录限流。
    trust_proxy_headers: bool = False
    # W5-05：单进程部署时由 FastAPI 托管 apps/web/dist；默认关闭，开发仍用 Vite。
    serve_web: bool = False
    web_dist: str = str(ROOT_DIR / "apps" / "web" / "dist")
    # make seed 的演示账号密码；不设时种子脚本会明确报错。
    seed_password: str | None = None
    # 上传头像目录（AUTH-8）：默认 server/data/avatars，随数据库一起备份。
    avatar_dir: str = str(SERVER_DIR / "data" / "avatars")
    # 团队资源文件目录（RESOURCE-2）：默认 server/data/files，按团队分目录，随数据库一起备份。
    files_dir: str = str(SERVER_DIR / "data" / "files")
    # 单文件与单团队总量上限（ADB-008 决策）。
    max_upload_bytes: int = 20 * 1024 * 1024
    max_team_files_bytes: int = 500 * 1024 * 1024

    @field_validator("database_url")
    @classmethod
    def _resolve_database_url(cls, value: str) -> str:
        return resolve_database_url(value)

    @property
    def avatar_path(self) -> Path:
        return Path(self.avatar_dir)

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


MISSING_SECRET_KEY_HINT = (
    "缺少 SECRET_KEY：请在仓库根目录执行 `python scripts/init_env.py`"
    "（或 `cp .env.example .env`）生成 .env 后再启动。"
)


def load_settings() -> Settings:
    """加载配置；缺少 SECRET_KEY 时给出可操作提示而不是 Pydantic 堆栈。"""
    try:
        return Settings()
    except ValidationError as exc:
        if any(error["loc"] == ("secret_key",) for error in exc.errors()):
            raise RuntimeError(MISSING_SECRET_KEY_HINT) from exc
        raise


@lru_cache
def get_settings() -> Settings:
    return load_settings()
