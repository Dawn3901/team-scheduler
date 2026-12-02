"""AUTH-7：登录失败限流。

单进程内存实现：按 (客户端 IP, 用户名) 记录最近 60 秒的失败时间点，
第 6 次尝试在进入密码校验前返回 429，避免 bcrypt 被暴力撞库消耗。
不做跨进程共享；部署必须保持 `--workers 1`，重启后计数清零。
"""

from __future__ import annotations

import math
import time
from collections import deque
from collections.abc import Callable
from threading import Lock

from fastapi import Request

from app.config import get_settings
from app.constants import LOGIN_FAILURE_LIMIT, LOGIN_FAILURE_WINDOW_SECONDS
from app.errors import ApiError

Clock = Callable[[], float]


class LoginRateLimiter:
    def __init__(
        self,
        *,
        max_failures: int = LOGIN_FAILURE_LIMIT,
        window_seconds: float = LOGIN_FAILURE_WINDOW_SECONDS,
        clock: Clock = time.monotonic,
    ) -> None:
        if max_failures < 1:
            raise ValueError("max_failures must be positive")
        if window_seconds <= 0:
            raise ValueError("window_seconds must be positive")
        self._max_failures = max_failures
        self._window = float(window_seconds)
        self._clock = clock
        self._failures: dict[tuple[str, str], deque[float]] = {}
        self._lock = Lock()
        self._last_sweep = clock()

    @staticmethod
    def _key(ip: str, username: str) -> tuple[str, str]:
        return ip or "unknown", username

    def _live_failures(
        self, key: tuple[str, str], now: float
    ) -> deque[float] | None:
        """移除窗口外的失败记录；没有剩余记录时顺手删 key。调用方需持锁。"""
        failures = self._failures.get(key)
        if failures is None:
            return None
        while failures and now - failures[0] >= self._window:
            failures.popleft()
        if not failures:
            self._failures.pop(key, None)
            return None
        return failures

    def check(self, ip: str, username: str) -> None:
        """尝试前检查；已达上限时抛 429，不消耗密码校验。"""
        now = self._clock()
        key = self._key(ip, username)
        with self._lock:
            failures = self._live_failures(key, now)
            if failures is None or len(failures) < self._max_failures:
                return
            retry_after = max(1, math.ceil(self._window - (now - failures[0])))
        raise ApiError(
            429,
            "RATE_LIMITED",
            "登录尝试过于频繁，请稍后再试",
            headers={"Retry-After": str(retry_after)},
        )

    def record_failure(self, ip: str, username: str) -> None:
        now = self._clock()
        key = self._key(ip, username)
        with self._lock:
            failures = self._live_failures(key, now)
            if failures is None:
                failures = deque()
                self._failures[key] = failures
            failures.append(now)
            self._sweep(now)

    def reset(self, ip: str, username: str) -> None:
        with self._lock:
            self._failures.pop(self._key(ip, username), None)

    def reset_all(self) -> None:
        """测试/管理用；生产重启即清零。"""
        with self._lock:
            self._failures.clear()
            self._last_sweep = self._clock()

    def _sweep(self, now: float) -> None:
        """每窗口清一次过期 key，避免大量一次性用户名长期占用内存。调用方需持锁。"""
        if now - self._last_sweep < self._window:
            return
        for key in list(self._failures):
            self._live_failures(key, now)
        self._last_sweep = now

    def _size(self) -> int:
        with self._lock:
            return len(self._failures)


def client_ip(request: Request) -> str:
    """取客户端 IP；只有显式信任反代时才读 X-Forwarded-For 的最后一跳。

    取最后一跳而不是第一跳：Nginx 的 `$proxy_add_x_forwarded_for` 会把
    真实来源追加到客户端自带头的后面；若取第一跳，客户端可伪造前缀绕过限流。
    """
    settings = get_settings()
    if settings.trust_proxy_headers:
        forwarded = request.headers.get("x-forwarded-for", "")
        last = forwarded.rsplit(",", 1)[-1].strip()
        if last:
            return last[:64]
    return (request.client.host if request.client else "") or "unknown"


login_rate_limiter = LoginRateLimiter()
