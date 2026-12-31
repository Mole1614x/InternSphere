#!/usr/bin/env bash
# ONLY the ephemeral browser-test postgres service; no network DB access.
set -euo pipefail
: "${CI:?CI only}"
: "${POSTGRES_CONTAINER:?disposable postgres service container required}"
[[ "$CI" = true && "${POSTGRES_DB:-}" = intersphere_browser_ci && "$POSTGRES_CONTAINER" =~ ^[a-f0-9]{12,64}$ ]]
umask 077
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
source_db=intersphere_browser_ci
restore_db=intersphere_restore_ci
psql_db() { docker exec -i "$POSTGRES_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U intersphere_ci -d "$1"; }
docker exec "$POSTGRES_CONTAINER" pg_dump -U intersphere_ci --format=custom --no-owner --no-acl "$source_db" > "$tmp/backup.dump"
docker exec "$POSTGRES_CONTAINER" createdb -U intersphere_ci "$restore_db"
docker exec -i "$POSTGRES_CONTAINER" pg_restore -U intersphere_ci --exit-on-error --no-owner --no-acl -d "$restore_db" < "$tmp/backup.dump"
for db in "$source_db" "$restore_db"; do
  psql_db "$db" > "$tmp/$db.counts" <<'SQL'
SELECT format('SELECT %L || '':'' || count(*) FROM %I.%I;', schemaname || '.' || tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname='public' ORDER BY tablename
\gexec
SQL
  psql_db "$db" > "$tmp/$db.constraints" <<'SQL'
SELECT json_build_array(conrelid::regclass::text, conname, contype, convalidated, pg_get_constraintdef(oid, true))::text
FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY 1;
SQL
done
diff -q "$tmp/$source_db.counts" "$tmp/$restore_db.counts"
diff -u "$tmp/$source_db.constraints" "$tmp/$restore_db.constraints"
echo "Disposable PostgreSQL dump/restore verified: table row counts and constraints match."
