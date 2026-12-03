"""AI 凭证库：AES-GCM 加密、每用户 AAD、主密钥版本与轮换。

明文只在保存/调用供应商的瞬间存在于进程内存；数据库只存密文。
"""

from __future__ import annotations

import base64
import binascii
import os
from dataclasses import dataclass

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import ApiError
from app.models import AiCredential, User, now_utc
from app.services.ai_url import validate_public_https_url

KEY_BYTES = 32
NONCE_BYTES = 12
MAX_KEY_LENGTH = 512


@dataclass(frozen=True)
class CredentialStatus:
    configured: bool
    last4: str | None
    base_url: str | None
    model: str | None
    updated_at: str | None
    key_version: int | None


@dataclass(frozen=True)
class ChatCredential:
    api_key: str
    base_url: str
    model: str


def _decode_master_key(raw: str, *, label: str) -> bytes:
    try:
        key = base64.b64decode(raw.strip(), validate=True)
    except (binascii.Error, ValueError):
        raise ApiError(503, "AI_UNAVAILABLE", f"{label} 不是合法的 base64") from None
    if len(key) != KEY_BYTES:
        raise ApiError(503, "AI_UNAVAILABLE", f"{label} 必须是 32 字节 base64")
    return key


def _key_for_version(version: int) -> bytes:
    settings = get_settings()
    if version == settings.ai_credential_key_version:
        raw = settings.ai_credential_key
        label = "AI_CREDENTIAL_KEY"
    elif version == settings.ai_credential_key_version - 1:
        raw = settings.ai_credential_key_previous
        label = "AI_CREDENTIAL_KEY_PREVIOUS"
    else:
        raise ApiError(503, "AI_UNAVAILABLE", "AI 凭证版本不可用，请重新保存 API Key")
    if raw is None or not raw.get_secret_value().strip():
        raise ApiError(
            503,
            "AI_UNAVAILABLE",
            "AI 凭证库未配置主密钥：请设置 AI_CREDENTIAL_KEY",
        )
    return _decode_master_key(raw.get_secret_value(), label=label)


def _aad(user_id: int, version: int) -> bytes:
    return f"ai-credential:{user_id}:{version}".encode()


def _validate_api_key(raw: str) -> str:
    key = raw.strip()
    if not key or len(key) > MAX_KEY_LENGTH or "\r" in key or "\n" in key:
        raise ApiError(
            422,
            "VALIDATION_ERROR",
            "API Key 不能为空、超过 512 字符或包含换行",
        )
    return key


def _validate_model(raw: str) -> str:
    model = raw.strip()
    if not model or len(model) > 100:
        raise ApiError(422, "VALIDATION_ERROR", "模型名称不能为空且不超过 100 字符")
    return model


def _status_from(record: AiCredential) -> CredentialStatus:
    return CredentialStatus(
        configured=True,
        last4=record.key_last4,
        base_url=record.base_url,
        model=record.model,
        updated_at=record.updated_at.isoformat() if record.updated_at else None,
        key_version=record.key_version,
    )


def status(db: Session, user: User) -> CredentialStatus:
    record = db.get(AiCredential, user.id)
    if record is None:
        return CredentialStatus(
            configured=False,
            last4=None,
            base_url=None,
            model=None,
            updated_at=None,
            key_version=None,
        )
    return _status_from(record)


def save(db: Session, user: User, *, api_key: str, base_url: str, model: str) -> CredentialStatus:
    key = _validate_api_key(api_key)
    url = validate_public_https_url(base_url)
    model_name = _validate_model(model)
    version = get_settings().ai_credential_key_version
    master = _key_for_version(version)
    nonce = os.urandom(NONCE_BYTES)
    ciphertext = AESGCM(master).encrypt(
        nonce, key.encode("utf-8"), _aad(user.id, version)
    )
    now = now_utc()
    record = db.get(AiCredential, user.id)
    if record is None:
        record = AiCredential(
            user_id=user.id,
            base_url=url,
            model=model_name,
            key_ciphertext=ciphertext,
            key_nonce=nonce,
            key_version=version,
            key_last4=key[-4:],
            created_at=now,
            updated_at=now,
        )
        db.add(record)
    else:
        record.base_url = url
        record.model = model_name
        record.key_ciphertext = ciphertext
        record.key_nonce = nonce
        record.key_version = version
        record.key_last4 = key[-4:]
        record.updated_at = now
    db.commit()
    db.refresh(record)
    return _status_from(record)


def delete(db: Session, user: User) -> None:
    record = db.get(AiCredential, user.id)
    if record is not None:
        db.delete(record)
        db.commit()


def chat_credential(db: Session, user: User) -> ChatCredential | None:
    record = db.get(AiCredential, user.id)
    if record is None:
        return None
    master = _key_for_version(record.key_version)
    try:
        plaintext = AESGCM(master).decrypt(
            record.key_nonce,
            record.key_ciphertext,
            _aad(record.user_id, record.key_version),
        ).decode("utf-8")
    except Exception:  # noqa: BLE001 - 密文/主密钥不匹配时不回显细节
        raise ApiError(503, "AI_UNAVAILABLE", "AI 凭证无法解密，请重新保存 API Key") from None

    # 主密钥轮换：旧版本记录在读取时自动用当前版本重加密。
    current_version = get_settings().ai_credential_key_version
    if record.key_version != current_version:
        nonce = os.urandom(NONCE_BYTES)
        current = _key_for_version(current_version)
        record.key_ciphertext = AESGCM(current).encrypt(
            nonce, plaintext.encode("utf-8"), _aad(user.id, current_version)
        )
        record.key_nonce = nonce
        record.key_version = current_version
        record.updated_at = now_utc()
        db.commit()
    return ChatCredential(api_key=plaintext, base_url=record.base_url, model=record.model)
