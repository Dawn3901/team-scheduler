"""RESOURCE-2：团队文件字节落盘（ADR-008）。

- 元数据进库，字节进 `server/data/files/<team_id>/<随机名>`；
- 文件名永远由服务端生成，不拼接用户输入，杜绝路径穿越；
- 校验顺序：大小 → 扩展名白名单 → 魔数，任何一步失败都不落盘。
"""

from __future__ import annotations

import hashlib
import uuid
from pathlib import Path

from app.errors import ApiError

# 允许上传的类型（扩展名 → 嗅探到该扩展名时使用的 MIME）。
# 旧二进制 Office 格式（doc/xls/ppt）不在表内：无法安全预览，提示另存为新格式。
EXTENSION_MIME: dict[str, str] = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "gif": "image/gif",
    "webp": "image/webp",
    "txt": "text/plain",
    "md": "text/markdown",
    "csv": "text/csv",
}
LEGACY_OFFICE = {"doc", "xls", "ppt"}
# 只有图片与 PDF 允许内联预览；其他一律附件下载。
INLINE_EXTENSIONS = {"png", "jpg", "jpeg", "gif", "webp", "pdf"}
IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "gif", "webp"}
MAX_FILENAME = 200


def mime_for(extension: str) -> str:
    return EXTENSION_MIME.get(extension, "application/octet-stream")


def is_inline(filename: str) -> bool:
    """只有图片与 PDF 允许 inline 预览（ADR-008）。"""
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    return extension in INLINE_EXTENSIONS


def sniff_full(data: bytes) -> tuple[str, str] | None:
    """更精确的图片嗅探：返回 (扩展名, MIME)；用于识别被改名成 .png 的非 PNG 文件。"""
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png", "image/png"
    if data[:3] == b"\xff\xd8\xff":
        return "jpg", "image/jpeg"
    if data[:6] in {b"GIF87a", b"GIF89a"}:
        return "gif", "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp", "image/webp"
    return None


def sniff_extension(data: bytes) -> str | None:
    """按魔数识别常见格式；识别不了返回 None（调用方决定是否接受）。"""
    if data.startswith(b"%PDF-"):
        return "pdf"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith(b"GIF87a") or data.startswith(b"GIF89a"):
        return "gif"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    # OOXML 是 zip 容器（docx/xlsx/pptx 共享魔数），靠扩展名进一步区分。
    if data.startswith(b"PK\x03\x04"):
        return "zip"
    return None


def normalize_filename(raw: str | None) -> tuple[str, str]:
    """返回 (展示名, 小写扩展名)；非法文件名抛 422。"""
    name = (raw or "").replace("\\", "/").split("/")[-1].strip()
    name = "".join(ch for ch in name if ch.isprintable())
    if not name or name in {".", ".."}:
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "文件名不能为空")
    if len(name) > MAX_FILENAME:
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "文件名最多200个字符")
    if "." not in name:
        raise ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "文件需要带扩展名")
    extension = name.rsplit(".", 1)[1].lower()
    if extension in LEGACY_OFFICE:
        raise ApiError(
            415,
            "UNSUPPORTED_MEDIA_TYPE",
            "不支持 .doc/.xls/.ppt 旧格式，请另存为 .docx/.xlsx/.pptx 后再上传",
        )
    if extension not in EXTENSION_MIME:
        raise ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "不支持该文件类型")
    return name, extension


def validate_content(data: bytes, extension: str, max_bytes: int) -> None:
    if not data:
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "文件为空")
    if len(data) > max_bytes:
        raise ApiError(413, "FILE_TOO_LARGE", f"单个文件不能超过 {max_bytes // (1024 * 1024)} MB")
    sniffed = sniff_extension(data)
    if extension in {"docx", "xlsx", "pptx"}:
        if sniffed != "zip":
            raise ApiError(422, "UNPROCESSABLE_ENTITY", "文件内容与扩展名不一致")
        return
    if extension in IMAGE_EXTENSIONS:
        detected = sniff_full(data)
        if detected is None:
            raise ApiError(
                422,
                "UNPROCESSABLE_ENTITY",
                "文件内容不是有效的图片（可能被重命名过），请上传原始图片",
            )
        # jpg 与 jpeg 是同一格式，允许互换扩展名；其它类型必须与内容一致。
        actual = detected[0]
        if "jpg" in {extension, actual} and {extension, actual} <= {"jpg", "jpeg"}:
            return
        if actual != extension:
            raise ApiError(422, "UNPROCESSABLE_ENTITY", "文件内容与扩展名不一致")
        return
    if extension in {"txt", "md", "csv"}:
        # 纯文本没有魔数：拒绝明显的二进制内容（含 NUL 字节）。
        if b"\x00" in data[:4096]:
            raise ApiError(422, "UNPROCESSABLE_ENTITY", "文件内容与扩展名不一致")
        return
    if sniffed != extension:
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "文件内容与扩展名不一致")


def team_directory(root: Path, team_id: int) -> Path:
    directory = (root / str(team_id)).resolve()
    if not directory.is_relative_to(root.resolve()):
        raise ApiError(422, "UNPROCESSABLE_ENTITY", "非法的存储位置")
    return directory


def save(root: Path, team_id: int, data: bytes) -> tuple[str, str]:
    """写入字节，返回 (stored_name, sha256)。随机名保证不冲突。"""
    directory = team_directory(root, team_id)
    directory.mkdir(parents=True, exist_ok=True)
    stored_name = uuid.uuid4().hex
    (directory / stored_name).write_bytes(data)
    return stored_name, hashlib.sha256(data).hexdigest()


def locate(root: Path, team_id: int, stored_name: str) -> Path | None:
    """按库里的随机名定位文件；再次校验仍在团队目录内。"""
    directory = team_directory(root, team_id)
    path = (directory / stored_name).resolve()
    if not path.is_relative_to(directory) or not path.is_file():
        return None
    return path


def remove(root: Path, team_id: int, stored_name: str) -> None:
    path = locate(root, team_id, stored_name)
    if path is not None:
        path.unlink(missing_ok=True)
