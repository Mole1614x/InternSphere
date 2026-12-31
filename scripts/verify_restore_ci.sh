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
SELECT format($fmt$
SELECT %L || ':' || count(*) || ':' || encode(sha256(convert_to(coalesce(string_agg(row_hash, '' ORDER BY row_hash), ''), 'UTF8')), 'hex')
FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text, 'UTF8')), 'hex') AS row_hash FROM %I.%I t) q;
$fmt$, schemaname || '.' || tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname='public' ORDER BY tablename
\gexec
SQL
  psql_db "$db" > "$tmp/$db.constraints" <<'SQL'
SELECT json_build_array(conrelid::regclass::text, conname, contype, convalidated, pg_get_constraintdef(oid, true))::text
FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY 1;
SQL
done
diff -q "$tmp/$source_db.counts" "$tmp/$restore_db.counts"
# pg_dump/restore can canonicalize a varchar array cast as casts on the
# individual string literals. Normalize ONLY this observed equivalent form.
# Every constraint identity, type, validation flag, value and other expression
# still has to match. Never discard a constraint or compare counts alone.
python - "$tmp/$source_db.constraints" "$tmp/$restore_db.constraints" <<'PYCODE'
import json
import re
import sys
from pathlib import Path

array_cast = re.compile(r"ARRAY\[(('[a-z0-9_]+'::character varying)(, '[a-z0-9_]+'::character varying)*)\]::text\[\]")
for arg in sys.argv[1:]:
    path = Path(arg)
    rows = [json.loads(line) for line in path.read_text().splitlines()]
    for row in rows:
        if row[2] == "c":
            row[4] = array_cast.sub(lambda m: "ARRAY[" + m[1].replace("::character varying", "::character varying::text") + "]", row[4])
    path.write_text("".join(json.dumps(r, sort_keys=True) + "\n" for r in sorted(rows)))
PYCODE
diff -u "$tmp/$source_db.constraints" "$tmp/$restore_db.constraints"
# Exercise one meaningful constraint in the isolated restored database.
psql_db "$restore_db" <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users) THEN RAISE EXCEPTION 'Restore fixture has no users'; END IF;
  BEGIN
    UPDATE users SET email = 'INVALID' WHERE id = (SELECT min(id) FROM users);
    RAISE EXCEPTION 'Restored email constraint was not enforced';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;
SQL
echo "Disposable PostgreSQL dump/restore verified: table row counts, SHA-256 row digests and constraints match. Restored validation enforced."
