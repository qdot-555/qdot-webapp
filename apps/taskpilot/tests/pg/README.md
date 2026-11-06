# Real-PostgreSQL tests

Suites here (`*.pgtest.ts`) write rows, so they run only against a disposable
local container — never the shared dev database. `race-db.ts` refuses any
other target.

```sh
# 1. Schema-only, read-only dump of the dev schema (no data rows):
node tests/pg/setup/dump-schema.mjs        # writes tests/pg/.schema/ (gitignored)
#    (reads .env.local here, or the file named by TASKPILOT_ENV_FILE)
# 2. Start the container on 127.0.0.1:55432 (tmpfs) and load stubs + schema:
tests/pg/setup/up.sh
# 3. Run:
yarn test:pg
# Throw it all away:
docker rm -f qdot-race-pg
```

`setup/supabase-stubs.sql` stands in for the Supabase-provided objects the
schema references (`anon`/`authenticated`/`service_role` roles, `auth.users`,
`auth.uid()`). Trigram indexes and `supabase_functions` webhook triggers do not
load and are not needed here.

Fixtures are synthetic (`seedOrgs`, `seedBoard`, `approveLink`). There is no
auth server, so these suites call library code directly rather than HTTP
routes or the browser.
