import { afterAll, describe, expect, it } from "vitest";
import { assertLocalTestDb, openTestDb, seedBoard, seedOrgs } from "./race-db";

describe("tests/pg harness", () => {
  const db = openTestDb();
  afterAll(() => db.end());

  it("refuses any database other than the local container", () => {
    expect(() => assertLocalTestDb("postgres://u:p@db.example.com:5432/postgres")).toThrow(/Refusing/);
    expect(() => assertLocalTestDb("postgres://u:p@127.0.0.1:5432/qdot_race")).toThrow(/Refusing/);
  });

  it("has the delegation schema loaded", async () => {
    const rows = await db.raw`select table_name from information_schema.tables
      where table_schema='public' and table_name in ('tasks','task_delegations','org_delegation_links','memberships','task_assignees','audit_log')`;
    expect(rows.map((r) => r.table_name).sort()).toEqual(
      ["audit_log", "memberships", "org_delegation_links", "task_assignees", "task_delegations", "tasks"]
    );
  });

  it("seeds synthetic orgs, a board and a task", async () => {
    const orgs = await seedOrgs(db.raw, ["A"]);
    const board = await seedBoard(db.raw, orgs.A.orgId);
    const taskId = await board.newTask();
    const [t] = await db.raw`select org_id from tasks where id=${taskId}`;
    expect(t.org_id).toBe(orgs.A.orgId);
  });
});
