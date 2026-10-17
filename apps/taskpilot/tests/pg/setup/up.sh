#!/bin/sh
# Starts the disposable local Postgres for tests/pg and loads the schema.
# Data lives on tmpfs: `docker rm -f qdot-race-pg` throws everything away.
# Never points at a shared database.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
schema="$here/../.schema/schema-public.sql"
if [ ! -f "$schema" ]; then
  echo "Missing $schema — run: node tests/pg/setup/dump-schema.mjs (read-only dump of the dev schema)" >&2
  exit 1
fi
docker rm -f qdot-race-pg >/dev/null 2>&1 || true
docker run -d --name qdot-race-pg --label purpose=qdot-race-tests \
  -e POSTGRES_PASSWORD=localtest -e POSTGRES_DB=qdot_race \
  -p 127.0.0.1:55432:5432 --tmpfs /var/lib/postgresql/data:rw postgres:17 >/dev/null
i=0; until docker exec qdot-race-pg pg_isready -U postgres -d qdot_race >/dev/null 2>&1; do
  i=$((i+1)); [ "$i" -gt 30 ] && { echo "postgres did not start" >&2; exit 1; }; sleep 1; done
docker exec -i qdot-race-pg psql -q -U postgres -d qdot_race -v ON_ERROR_STOP=1 < "$here/supabase-stubs.sql"
# Known, irrelevant failures: trigram indexes (pg_trgm lives outside public) and
# supabase_functions webhook triggers. Everything else must load.
docker exec -i qdot-race-pg psql -q -U postgres -d qdot_race -v ON_ERROR_STOP=0 < "$schema" 2>&1 \
  | grep ERROR | grep -vE 'gin_trgm_ops|schema "supabase_functions" does not exist|schema "public" already exists' \
  && { echo "unexpected schema load errors above" >&2; exit 1; } || true
echo "qdot-race-pg ready on 127.0.0.1:55432 ($(docker exec qdot-race-pg psql -U postgres -d qdot_race -Atc "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE'") tables)"
