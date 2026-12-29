"""Bounded single-process login throttling; proxy/shared limits are deployment work."""
from collections import deque
from threading import Lock
from time import monotonic


class LoginRateLimiter:
    def __init__(self, limit: int = 20, window_seconds: int = 60, max_clients: int = 10000):
        self.limit = limit
        self.window_seconds = window_seconds
        self.max_clients = max_clients
        self._clients: dict[str, deque[float]] = {}
        self._lock = Lock()

    def allow(self, client: str, *, now: float | None = None) -> bool:
        now = monotonic() if now is None else now
        cutoff = now - self.window_seconds
        with self._lock:
            if client not in self._clients and len(self._clients) >= self.max_clients:
                # Remove expired buckets only; don't evict active clients to
                # let a burst of new addresses bypass an existing limit.
                expired = [key for key, entries in self._clients.items()
                           if not entries or entries[-1] <= cutoff]
                for key in expired:
                    del self._clients[key]
                if len(self._clients) >= self.max_clients:
                    return False
            entries = self._clients.setdefault(client, deque())
            while entries and entries[0] <= cutoff:
                entries.popleft()
            if len(entries) >= self.limit:
                return False
            entries.append(now)
            return True

    def clear(self) -> None:
        with self._lock:
            self._clients.clear()


login_limiter = LoginRateLimiter()
