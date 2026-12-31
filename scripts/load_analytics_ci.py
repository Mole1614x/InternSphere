"""Bounded read-only concurrency sample against the ephemeral local CI API."""
import json
import os
from concurrent.futures import ThreadPoolExecutor
from statistics import mean, median
from threading import Barrier
from time import perf_counter
from urllib.request import Request, urlopen

assert os.environ.get("CI") == "true"
assert os.environ.get("APP_ENV") == "test"
assert os.environ.get("POSTGRES_DB") == "intersphere_browser_ci"
BASE = "http://127.0.0.1:8000/api/v1"
body = json.dumps({"email": "browser-admin@example.com",
                   "password": os.environ["AUTH_E2E_ADMIN_PASSWORD"]}).encode()
with urlopen(Request(BASE + "/auth/login", data=body,
                     headers={"Content-Type": "application/json"}), timeout=20) as r:
    token = json.load(r)["access_token"]
headers = {"Authorization": "Bearer " + token}
path = BASE + "/admin/analytics?record_page_size=20"
# Warm the same endpoint once. Do not log returned identities or tokens.
with urlopen(Request(path, headers=headers), timeout=20) as r:
    assert r.status == 200
    r.read()
for count in (10, 25, 50, 100):
    barrier = Barrier(count)

    def read(_):
        barrier.wait(timeout=20)
        started = perf_counter()
        try:
            with urlopen(Request(path, headers=headers), timeout=30) as response:
                response.read()
                ok = response.status == 200
        except Exception:
            ok = False
        return (1000 * (perf_counter() - started), ok)

    started = perf_counter()
    with ThreadPoolExecutor(max_workers=count) as pool:
        results = list(pool.map(read, range(count)))
    elapsed = perf_counter() - started
    latencies = sorted(t for t, _ in results)
    errors = sum(not ok for _, ok in results)
    print(json.dumps({"event": "isolated_analytics_load", "concurrent_requests": count,
                      "mean_ms": round(mean(latencies), 2), "median_ms": round(median(latencies), 2),
                      "p95_ms": round(latencies[(95 * count + 99) // 100 - 1], 2),
                      "errors": errors, "requests_per_second": round(count / elapsed, 2)}), flush=True)
    if errors:
        raise RuntimeError("Isolated analytics concurrency check reported errors.")
