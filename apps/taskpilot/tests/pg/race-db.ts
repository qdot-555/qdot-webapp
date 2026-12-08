/**
 * Connection and fixtures for the real-PostgreSQL suites under tests/pg.
 *
 * These suites write rows, so they only ever run against the disposable local
 * container started by `tests/pg/setup/up.sh`. `assertLocalTestDb()` refuses
 * any other target, and the suite config points the app's own DATABASE_URL at
 * the same container so incidental writes (audit log) stay local too.
 *
 * Fixtures are synthetic: every id is a fresh uuid and every email is under
 * example.test.
 */

import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "@/db/schema";

export const LOCAL_PG_URL = "postgres://postgres:localtest@127.0.0.1:55432/qdot_race";

export function assertLocalTestDb(url: string | undefined = process.env.PG_TEST_DATABASE_URL): string {
  if (!url) throw new Error("PG_TEST_DATABASE_URL is not set");
  const u = new URL(url);
  if (u.hostname !== "127.0.0.1" || u.port !== "55432" || u.pathname !== "/qdot_race") {
    throw new Error(`Refusing to run against ${u.hostname}:${u.port}${u.pathname}; tests/pg only targets the local container`);
  }
  if (process.env.DATABASE_URL !== url) {
    throw new Error("DATABASE_URL must equal PG_TEST_DATABASE_URL so app-side writes stay in the test container");
  }
  return url;
}

/** Opens executors on separate connections; call `end()` in afterAll. */
export function openTestDb() {
  const url = assertLocalTestDb();
  const clients: ReturnType<typeof postgres>[] = [];
  const raw = postgres(url, { max: 1 });
  clients.push(raw);
  return {
    raw,
    /** A Drizzle executor on its own single connection, so two of them really interleave. */
    connection() {
      const c = postgres(url, { max: 1, prepare: false });
      clients.push(c);
      return drizzle(c, { schema });
    },
    /** A connection the caller closes itself, for loops that would otherwise exhaust the server. */
    scopedConnection() {
      const c = postgres(url, { max: 1, prepare: false });
      return { db: drizzle(c, { schema }), end: () => c.end({ timeout: 5 }) };
    },
    async end() {
      await Promise.all(clients.splice(0).map((c) => c.end({ timeout: 5 })));
    },
  };
}

export type OrgFixture = { orgId: string; adminUserId: string };

/** Creates organizations with one active admin each. */
export async function seedOrgs(raw: postgres.Sql, names: string[]): Promise<Record<string, OrgFixture>> {
  const out: Record<string, OrgFixture> = {};
  for (const name of names) {
    const orgId = crypto.randomUUID();
    const adminUserId = crypto.randomUUID();
    const tag = `${name.toLowerCase()}-${orgId.slice(0, 8)}`;
    await raw`insert into profiles (user_id, email) values (${adminUserId}, ${tag + "@example.test"})`;
    await raw`insert into organizations (id, name, organization_code, org_identifier) values (${orgId}, ${"Org " + name}, generate_organization_code('IN'), ${tag})`;
    await raw`insert into memberships (org_id, user_id, role, status) values (${orgId}, ${adminUserId}, 'admin', 'active')`;
    out[name] = { orgId, adminUserId };
  }
  return out;
}

export async function approveLink(raw: postgres.Sql, sourceOrgId: string, targetOrgId: string) {
  await raw`insert into org_delegation_links (source_org_id, target_org_id, status) values (${sourceOrgId}, ${targetOrgId}, 'approved')`;
}

/** A workspace, board and column owned by `orgId`, plus a factory for tasks on that board. */
export async function seedBoard(raw: postgres.Sql, orgId: string) {
  const [ws] = await raw`insert into workspaces (type, name, org_id) values ('organization', 'Test WS', ${orgId}) returning id`;
  const [board] = await raw`insert into boards (name, workspace_id, org_id) values ('Test board', ${ws.id}, ${orgId}) returning id`;
  const [col] = await raw`insert into columns (board_id, name) values (${board.id}, 'Todo') returning id`;
  return {
    workspaceId: ws.id as string,
    boardId: board.id as string,
    columnId: col.id as string,
    async newTask(title = "test task") {
      const [t] = await raw`insert into tasks (board_id, column_id, title, org_id, workspace_id)
        values (${board.id}, ${col.id}, ${title}, ${orgId}, ${ws.id}) returning id`;
      return t.id as string;
    },
  };
}
