"""用户自带 AI 服务地址校验：只允许公网 HTTPS，降低 SSRF 风险。"""

import ipaddress
from urllib.parse import urlsplit

from app.errors import ApiError

BLOCKED_AI_HOSTS = {"metadata.google.internal"}


def validate_public_https_url(raw: str) -> str:
    value = raw.strip().rstrip("/")
    if not value or len(value) > 500:
        raise ApiError(422, "VALIDATION_ERROR", "AI 服务地址不合法")
    try:
        parsed = urlsplit(value)
    except ValueError:
        raise ApiError(422, "VALIDATION_ERROR", "AI 服务地址不合法") from None
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or parsed.query
        or parsed.fragment
    ):
        raise ApiError(422, "VALIDATION_ERROR", "AI 服务地址必须是 HTTPS 公网地址")
    host = parsed.hostname.lower()
    if host in BLOCKED_AI_HOSTS or host == "localhost" or host.endswith(".localhost"):
        raise ApiError(422, "VALIDATION_ERROR", "AI 服务地址必须是 HTTPS 公网地址")
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        # 公网域名应至少包含一个点；拒绝内网短主机名与单标签主机名。
        if "." not in host:
            raise ApiError(422, "VALIDATION_ERROR", "AI 服务地址必须是 HTTPS 公网地址") from None
    else:
        if (
            address.is_private
            or address.is_loopback
            or address.is_link_local
            or address.is_reserved
            or address.is_unspecified
            or address.is_multicast
        ):
            raise ApiError(422, "VALIDATION_ERROR", "AI 服务地址必须是 HTTPS 公网地址")
    return value
