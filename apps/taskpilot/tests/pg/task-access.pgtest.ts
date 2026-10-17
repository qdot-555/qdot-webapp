import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { canUserViewTask } from "@/lib/tasks/visibility";
import { openTestDb, seedBoard, seedOrgs } from "./race-db";

// The owner-org access rule against the real schema: the assignee lookup must
// be valid SQL and must match only the caller's own assignment on this task.

describe("owner-org task access on real PostgreSQL", () => {
  const db = openTestDb();
  let orgA = "";
  let taskId = "";
  let otherTaskId = "";
  const users: Record<string, string> = {};

  beforeAll(async () => {
    const orgs = await seedOrgs(db.raw, ["A"]);
    orgA = orgs.A.orgId;
    users.admin = orgs.A.adminUserId;
    for (const role of ["member", "viewer"]) {
      for (const state of ["assigned", "unassigned"]) {
        const id = crypto.randomUUID();
        await db.raw`insert into profiles (user_id, email) values (${id}, ${`${role}-${state}-${id.slice(0, 8)}@example.test`})`;
        await db.raw`insert into memberships (org_id, user_id, role, status) values (${orgA}, ${id}, ${role}, 'active')`;
        users[`${role}-${state}`] = id;
      }
    }
    const board = await seedBoard(db.raw, orgA);
    taskId = await board.newTask("owned task");
    otherTaskId = await board.newTask("another task");
    await db.raw`insert into task_assignees (task_id, user_id) values
      (${taskId}, ${users["member-assigned"]}), (${taskId}, ${users["viewer-assigned"]}),
      (${otherTaskId}, ${users["member-unassigned"]})`; // assigned elsewhere must not count
  });
  afterAll(() => db.end());

  const cases: Array<[string, boolean, boolean]> = [
    ["admin", true, true],
    ["member-assigned", true, true],
    ["viewer-assigned", true, false],
    ["member-unassigned", false, false],
    ["viewer-unassigned", false, false],
  ];

  for (const [who, canView, canModify] of cases) {
    it(`${who}: view=${canView} modify=${canModify}`, async () => {
      const exec = db.connection();
      const ctx = await getTaskRelationshipContext(exec, taskId, users[who]);
      expect(ctx?.canViewTask).toBe(canView);
      expect(ctx?.canModifyTask).toBe(canModify);
      expect(ctx?.canViewCustomer).toBe(canView);
      expect(await canUserViewTask(exec, { taskId, userId: users[who] })).toBe(canView);
    });
  }
});
