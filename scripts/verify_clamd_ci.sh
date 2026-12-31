#!/usr/bin/env bash
# Only a loopback, short-lived ClamAV test daemon with one harmless test
# signature. This verifies the actual engine and protocol, not production's
# current malware definitions or the safety of arbitrary user files.
set -euo pipefail
[[ "${CI:-}" = true ]]
tmp=$(mktemp -d)
pid=""
trap 'if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi; rm -rf "$tmp"' EXIT
mkdir "$tmp/signatures"
python - "$tmp/signatures" <<'PY'
import sys
from pathlib import Path
Path(sys.argv[1], "qa.ndb").write_text(
    "InternSphere.QA.Signature:0:*:" + b"INTERN_SPHERE_QA_SIGNATURE_ONLY".hex() + "\n"
)
PY
cat > "$tmp/clamd.conf" <<CONFIG
Foreground yes
DatabaseDirectory $tmp/signatures
TCPAddr 127.0.0.1
TCPSocket 3310
StreamMaxLength 25M
CONFIG
clamd -c "$tmp/clamd.conf" > "$tmp/clamd.log" 2>&1 &
pid=$!
if ! python - <<'PY'
import socket
import time
for _ in range(30):
    try:
        with socket.create_connection(("127.0.0.1", 3310), timeout=1) as sock:
            sock.sendall(b"zPING\x00")
            if sock.recv(32) == b"PONG\x00":
                break
    except OSError:
        pass
    time.sleep(1)
else:
    raise SystemExit("Disposable ClamAV failed to start")
PY
then
  cat "$tmp/clamd.log" >&2
  exit 1
fi
RUN_REAL_CLAMD_CI=1 python -m pytest -q tests/test_project_storage.py -k real_clamd_signature_fixture
