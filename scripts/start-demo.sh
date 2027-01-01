#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
if [ ! -f .env.demo ]; then
  command -v openssl >/dev/null || { echo "Install openssl first." >&2; exit 1; }
  tmp=$(mktemp .env.demo.XXXXXX)
  trap 'rm -f "$tmp"' EXIT HUP INT TERM
  {
    printf 'DEMO_DB_PASSWORD=%s\n' "$(openssl rand -hex 24)"
    printf 'DEMO_JWT_SECRET=%s\n' "$(openssl rand -hex 32)"
    printf 'DEMO_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)"
    printf 'DEMO_INTERN_PASSWORD=%s\n' "$(openssl rand -hex 24)"
    printf 'DEMO_PORT=5173\n'
  } > "$tmp"
  # Never overwrite an existing evaluator's credentials.
  if ! ln "$tmp" .env.demo; then echo ".env.demo already exists; rerun." >&2; exit 1; fi
  rm -f "$tmp"
  trap - EXIT HUP INT TERM
fi
docker compose --env-file .env.demo -f compose.demo.yaml up -d --build --wait
echo "Local demo ready. Open localhost at DEMO_PORT (5173 by default)."
echo "Login: admin@intersphere.example.com or intern@intersphere.example.com."
echo "Initial passwords are in your private .env.demo file; change on first login."
