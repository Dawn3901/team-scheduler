"""AI 调用限流：单进程按用户每分钟次数 + 每日额度。"""

from __future__ import annotations

import math
import time
from collections import deque
from collections.abc import Callable
from datetime import UTC, datetime
from threading import Lock

from app.config import get_settings
from app.errors import ApiError


class AiRateLimiter:
    def __init__(self, *, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._minute: dict[int, deque[float]] = {}
        self._day: dict[int, tuple[str, int]] = {}
        self._lock = Lock()

    def check(self, user_id: int) -> None:
        settings = get_settings()
        now = self._clock()
        today = datetime.now(UTC).date().isoformat()
        with self._lock:
            hits = self._minute.get(user_id)
            if hits is not None:
                while hits and now - hits[0] >= 60:
                    hits.popleft()
            if hits and len(hits) >= settings.ai_rate_per_minute:
                retry_after = max(1, math.ceil(60 - (now - hits[0])))
                raise ApiError(
                    429,
                    "RATE_LIMITED",
                    "AI 调用过于频繁，请稍后再试",
                    headers={"Retry-After": str(retry_after)},
                )
            day, count = self._day.get(user_id, (today, 0))
            if day != today:
                day, count = today, 0
            if count >= settings.ai_daily_quota:
                raise ApiError(
                    429,
                    "RATE_LIMITED",
                    "今日 AI 调用额度已用完，请明天再试",
                )
            if hits is None:
                hits = deque()
                self._minute[user_id] = hits
            hits.append(now)
            self._day[user_id] = (day, count + 1)

    def reset_all(self) -> None:
        with self._lock:
            self._minute.clear()
            self._day.clear()


ai_rate_limiter = AiRateLimiter()
