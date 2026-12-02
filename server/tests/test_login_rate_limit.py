"""AUTH-7：登录失败限流器单元测试。"""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from starlette.requests import Request

from app.errors import ApiError
from app.services import login_rate_limit as module
from app.services.login_rate_limit import LoginRateLimiter, client_ip


class FakeClock:
    def __init__(self, now: float = 1000.0) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now


def make_limiter(clock: FakeClock | None = None) -> LoginRateLimiter:
    return LoginRateLimiter(clock=clock or FakeClock())


def fail(limiter: LoginRateLimiter, *, ip: str = "203.0.113.5", username: str = "lin") -> None:
    limiter.check(ip, username)
    limiter.record_failure(ip, username)


def test_allows_five_failures_then_blocks() -> None:
    limiter = make_limiter()
    for _ in range(5):
        fail(limiter)

    with pytest.raises(ApiError) as caught:
        limiter.check("203.0.113.5", "lin")

    assert caught.value.status_code == 429
    assert caught.value.code == "RATE_LIMITED"
    assert caught.value.headers["Retry-After"] == "60"


def test_window_rolls_over() -> None:
    clock = FakeClock()
    limiter = make_limiter(clock)
    for _ in range(5):
        fail(limiter)
    with pytest.raises(ApiError):
        limiter.check("203.0.113.5", "lin")

    clock.now += 59.9
    with pytest.raises(ApiError):
        limiter.check("203.0.113.5", "lin")

    clock.now += 0.2
    limiter.check("203.0.113.5", "lin")  # 窗口已过，允许再次尝试


def test_success_reset_clears_failures() -> None:
    limiter = make_limiter()
    for _ in range(5):
        fail(limiter)
    with pytest.raises(ApiError):
        limiter.check("203.0.113.5", "lin")

    limiter.reset("203.0.113.5", "lin")
    limiter.check("203.0.113.5", "lin")


def test_isolated_by_ip_and_username() -> None:
    limiter = make_limiter()
    for _ in range(5):
        fail(limiter)

    limiter.check("198.51.100.8", "lin")
    limiter.check("203.0.113.5", "chen")


def test_retry_after_counts_down() -> None:
    clock = FakeClock()
    limiter = make_limiter(clock)
    for _ in range(5):
        fail(limiter)

    clock.now += 15
    with pytest.raises(ApiError) as caught:
        limiter.check("203.0.113.5", "lin")

    assert caught.value.headers["Retry-After"] == "45"


def test_sweep_drops_stale_keys() -> None:
    clock = FakeClock()
    limiter = make_limiter(clock)
    for index in range(10):
        limiter.record_failure(f"198.51.100.{index}", "lin")

    clock.now += 61
    limiter.record_failure("203.0.113.5", "lin")

    assert limiter._size() == 1


def _request(
    *,
    headers: dict[str, str] | None = None,
    client: tuple[str, int] | None = ("203.0.113.5", 5000),
) -> Request:
    return Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/api/v1/auth/login",
            "headers": [
                (name.lower().encode(), value.encode()) for name, value in (headers or {}).items()
            ],
            "client": client,
            "query_string": b"",
        }
    )


def test_client_ip_ignores_forwarded_header_by_default(monkeypatch) -> None:
    monkeypatch.setattr(
        module, "get_settings", lambda: SimpleNamespace(trust_proxy_headers=False)
    )
    request = _request(headers={"X-Forwarded-For": "198.51.100.7"})

    assert client_ip(request) == "203.0.113.5"


def test_client_ip_uses_last_forwarded_hop_when_trusted(monkeypatch) -> None:
    monkeypatch.setattr(
        module, "get_settings", lambda: SimpleNamespace(trust_proxy_headers=True)
    )
    request = _request(headers={"X-Forwarded-For": "198.51.100.7, 10.0.0.1"})

    assert client_ip(request) == "10.0.0.1"


def test_client_ip_ignores_spoofed_forwarded_prefix(monkeypatch) -> None:
    """Nginx 追加真实来源时，攻击者伪造的前缀不能成为限流 key。"""
    monkeypatch.setattr(
        module, "get_settings", lambda: SimpleNamespace(trust_proxy_headers=True)
    )
    request = _request(
        headers={"X-Forwarded-For": "203.0.113.99, 198.51.100.7"}
    )

    assert client_ip(request) == "198.51.100.7"


def test_client_ip_falls_back_to_unknown_without_client(monkeypatch) -> None:
    monkeypatch.setattr(
        module, "get_settings", lambda: SimpleNamespace(trust_proxy_headers=False)
    )

    assert client_ip(_request(client=None)) == "unknown"
