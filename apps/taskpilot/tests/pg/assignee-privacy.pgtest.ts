import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// S5-A/B on real PostgreSQL, through the real routes. Each organization sees and edits
// only its own assignees; a request can never remove or overwrite another org's rows;
// assignment notifications go only to the caller's own org and carry no foreign data.
// Notifications are captured at createNotifications (delivery is blocked locally by the
// missing notifications.dedupe_key column — shared-dev hazard B2).

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  ctx: null as null | Record<string, unknown>,
  sent: [] as Array<Record<string, any>>,
}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => h.user,
  getUserContext: async () => h.ctx,
}));
vi.mock("@/lib/notifications/create", () => ({
  createNotification: async (n: Record<string, any>) => { h.sent.push(n); },
  createNotifications: async (ns: Array<Record<string, any>>) => { h.sent.push(...ns); },
}));
vi.mock("@/lib/files/index-writer", () => ({
  deleteExplorerEntriesForTask: async () => {}, indexAttachmentsAfterCommit: async () => {}, syncExplorerForTaskCustomers: async () => {},
}));
vi.mock("@/app/tasks/[taskId]/TaskDetailClient", () => ({ TaskDetailClient: (p: unknown) => p }));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const W: Record<string, string> = {};

async function addUser(label: string, orgKey: string, role: string) {
  const id = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`}, ${`Person ${label}`})`;
  await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[orgKey].orgId}, ${id}, ${role}, 'active', ${W[orgKey]})`;
  U[label] = id;
}
function as(label: string, orgKey: string, role: string) {
  h.user = { id: U[label], email: `${label}@example.test` };
  h.ctx = { id: U[label], email: `${label}@example.test`, activeWorkspace: { id: W[orgKey], type: "organization", name: orgKey, slug: null, role, orgId: orgs[orgKey].orgId } };
}

/** A fresh task: A→B→C and A→X live, one assignee per org, two history entries. */
async function fixtureTask() {
  const taskId = await board.newTask("Privacy fixture task");
  const ins = async (by: string, to: string, parent: string | null = null) =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, 'active') returning id`)[0].id as string;
  const AB = await ins("A", "B");
  const BC = await ins("B", "C", AB);
  const AX = await ins("A", "X");
  const row = (userId: string, delegationId: string | null, orgKey: string) =>
    db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${userId}, ${delegationId}, ${orgs[orgKey].orgId})`;
  await row(U.staffA, null, "A");
  await row(U.staffB, AB, "B");
  await row(U.staffC, BC, "C");
  await row(U.staffX, AX, "X");
  await db.raw`insert into task_delegation_history (task_id, from_assignee_user_ids, to_assignee_user_ids, delegated_by_user_id, reason, related_changes)
    values (${taskId}, ${[]}::uuid[], ${[U.staffA]}::uuid[], ${U.adminA}, 'owner assigns', ${JSON.stringify({ customers: { from: null, to: "Secret Customer Ltd" } })}::jsonb)`;
  await db.raw`insert into task_delegation_history (task_id, from_assignee_user_ids, to_assignee_user_ids, delegated_by_user_id, reason)
    values (${taskId}, ${[]}::uuid[], ${[U.staffB]}::uuid[], ${U.adminB}, 'B assigns')`;
  return { taskId, AB, BC, AX };
}
const rowsOf = async (taskId: string) =>
  (await db.raw`select user_id, delegation_id, source_org_id from task_assignees where task_id = ${taskId} order by user_id`)
    .map((r) => `${r.user_id}|${r.delegation_id ?? "-"}|${r.source_org_id}`);
const req = (body?: unknown, url = "http://x/api/tasks/t") => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL(url), url, headers: new Headers() }) as never;
const params = (taskId: string) => ({ params: Promise.resolve({ taskId }) });

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C", "X"]);
  for (const [s, t] of [["A", "B"], ["B", "C"], ["A", "X"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  W.A = board.workspaceId;
  for (const k of ["B", "C", "X"]) W[k] = (await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${k}, ${orgs[k].orgId}) returning id`)[0].id;
  for (const k of ["A", "B", "C", "X"]) {
    U[`admin${k}`] = orgs[k].adminUserId;
    await db.raw`update memberships set workspace_id = ${W[k]} where org_id = ${orgs[k].orgId}`;
    await db.raw`update profiles set display_name = ${`Person admin${k}`} where user_id = ${orgs[k].adminUserId}`;
  }
  await addUser("staffA", "A", "member");
  await addUser("staffA2", "A", "member");
  await addUser("staffB", "B", "member");
  await addUser("staffB2", "B", "member");
  await addUser("staffC", "C", "member");
  await addUser("staffX", "X", "member");
});
afterAll(() => db.end());
beforeEach(() => { h.sent.length = 0; });

describe("S5-A: who sees which assignees", () => {
  const visible = async (label: string, orgKey: string, taskId: string) => {
    as(label, orgKey, "admin");
    const { GET } = await import("@/app/api/tasks/[taskId]/route");
    const res = (await GET(req(), params(taskId))) as Response;
    const text = await res.text();
    const body = JSON.parse(text);
    return { ids: (body.task.assignees as Array<{ userId: string }>).map((a) => a.userId).sort(), text };
  };
  for (const [admin, org, own] of [["adminA", "A", "staffA"], ["adminB", "B", "staffB"], ["adminC", "C", "staffC"], ["adminX", "X", "staffX"]] as const) {
    it(`${org} sees only its own assignee in GET /api/tasks/:id, and no other org's names`, async () => {
      const { taskId } = await fixtureTask();
      const { ids, text } = await visible(admin, org, taskId);
      expect(ids).toEqual([U[own]]);
      for (const other of ["staffA", "staffB", "staffC", "staffX"].filter((x) => x !== own)) {
        expect(text).not.toContain(U[other]);
        expect(text).not.toContain(`Person ${other}`);
      }
    });
  }

  it("the task page gives a delegate only its own assignees", async () => {
    const { taskId } = await fixtureTask();
    as("adminB", "B", "admin");
    const { default: Page } = await import("@/app/tasks/[taskId]/page");
    const el = (await Page({ params: Promise.resolve({ taskId }) })) as { props: { task: { assignees: Array<{ userId: string }> } } };
    expect(el.props.task.assignees.map((a) => a.userId)).toEqual([U.staffB]);
  });
});

describe("S5-A: assignment edits stay inside the caller's org", () => {
  const patch = async (label: string, orgKey: string, taskId: string, assigneeUserIds: string[]) => {
    as(label, orgKey, "admin");
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    return ((await PATCH(req({ assigneeUserIds }), params(taskId))) as Response).status;
  };

  it("a delegate adds a teammate; every other org's rows are untouched", async () => {
    const { taskId, AB } = await fixtureTask();
    const before = await rowsOf(taskId);
    expect(await patch("adminB", "B", taskId, [U.staffB, U.staffB2])).toBe(200);
    const after = await rowsOf(taskId);
    expect(after).toContain(`${U.staffB2}|${AB}|${orgs.B.orgId}`);
    for (const r of before) expect(after).toContain(r);
  });

  it("a stale payload carrying another org's assignee is rejected and changes nothing", async () => {
    const { taskId } = await fixtureTask();
    const before = await rowsOf(taskId);
    expect(await patch("adminB", "B", taskId, [U.staffB, U.staffA])).toBe(400);
    expect(await rowsOf(taskId)).toEqual(before);
    expect(h.sent).toEqual([]);
  });

  it("a delegate clearing its list removes only its own rows", async () => {
    const { taskId } = await fixtureTask();
    expect(await patch("adminB", "B", taskId, [])).toBe(200);
    const after = await rowsOf(taskId);
    expect(after.some((r) => r.startsWith(U.staffB))).toBe(false);
    for (const u of ["staffA", "staffC", "staffX"]) expect(after.some((r) => r.startsWith(U[u]))).toBe(true);
  });

  it("the owner replaces its own assignees without touching delegates' rows", async () => {
    const { taskId } = await fixtureTask();
    expect(await patch("adminA", "A", taskId, [U.staffA2])).toBe(200);
    const after = await rowsOf(taskId);
    expect(after.some((r) => r.startsWith(U.staffA + "|"))).toBe(false);
    expect(after).toContain(`${U.staffA2}|-|${orgs.A.orgId}`);
    for (const u of ["staffB", "staffC", "staffX"]) expect(after.some((r) => r.startsWith(U[u]))).toBe(true);
  });

  it("the owner cannot assign a delegate org's member", async () => {
    const { taskId } = await fixtureTask();
    const before = await rowsOf(taskId);
    expect(await patch("adminA", "A", taskId, [U.staffA, U.staffB2])).toBe(400);
    expect(await rowsOf(taskId)).toEqual(before);
  });

  it("history records only the caller's own scope (no other org shown as removed)", async () => {
    const { taskId } = await fixtureTask();
    expect(await patch("adminB", "B", taskId, [U.staffB2])).toBe(200);
    const [last] = await db.raw`select from_assignee_user_ids f, to_assignee_user_ids t from task_delegation_history where task_id = ${taskId} order by created_at desc limit 1`;
    expect([...last.f].sort()).toEqual([U.staffB]);
    expect([...last.t].sort()).toEqual([U.staffB2]);
  });
});

describe("S5-B: assignment notifications", () => {
  const patch = async (label: string, orgKey: string, taskId: string, assigneeUserIds: string[]) => {
    as(label, orgKey, "admin");
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    return ((await PATCH(req({ assigneeUserIds }), params(taskId))) as Response).status;
  };
  const summary = () => h.sent.map((n) => `${n.type}:${n.recipientUserId}`).sort();

  it("a delegate's change notifies only its own added teammate — nobody in other orgs is told they were removed", async () => {
    const { taskId } = await fixtureTask();
    expect(await patch("adminB", "B", taskId, [U.staffB, U.staffB2])).toBe(200);
    expect(summary()).toEqual([`task_assigned:${U.staffB2}`]);
  });

  it("removals notify only the removed members of the caller's org", async () => {
    const { taskId } = await fixtureTask();
    expect(await patch("adminB", "B", taskId, [])).toBe(200);
    expect(summary()).toEqual([`task_collaborator_removed:${U.staffB}`]);
  });

  it("an owner change notifies only owner-org members", async () => {
    const { taskId } = await fixtureTask();
    expect(await patch("adminA", "A", taskId, [U.staffA2])).toBe(200);
    expect(summary()).toEqual([`task_assigned:${U.staffA2}`, `task_collaborator_removed:${U.staffA}`].sort());
  });

  it("notification text and metadata carry no other org's people, customers or org identity", async () => {
    const { taskId } = await fixtureTask();
    expect(await patch("adminB", "B", taskId, [U.staffB, U.staffB2])).toBe(200);
    const text = JSON.stringify(h.sent);
    for (const s of ["Secret Customer", "Person staffA", "Person staffC", "Person staffX", U.staffA, U.staffC, U.staffX]) expect(text).not.toContain(s);
    for (const n of h.sent) expect(Object.keys(n.meta ?? {}).sort()).toEqual(["boardId", "orgId", "taskId"]);
  });
});

describe("S5-A: delegation history shows each org only its own entries", () => {
  const history = async (label: string, orgKey: string, taskId: string) => {
    as(label, orgKey, "admin");
    const { GET } = await import("@/app/api/tasks/[taskId]/delegation-history/route");
    const res = (await GET(req(), params(taskId))) as Response;
    const text = await res.text();
    return { body: JSON.parse(text), text };
  };

  it("a delegate sees its own entry, not the owner's, and no customer data", async () => {
    const { taskId } = await fixtureTask();
    const { body, text } = await history("adminB", "B", taskId);
    expect(body.history.map((e: { reason: string }) => e.reason)).toEqual(["B assigns"]);
    expect(text).not.toContain("Secret Customer");
    expect(text).not.toContain(U.staffA);
    expect(text).not.toContain("Person adminA");
  });

  it("the owner sees its own entry, not the delegate's", async () => {
    const { taskId } = await fixtureTask();
    const { body, text } = await history("adminA", "A", taskId);
    expect(body.history.map((e: { reason: string }) => e.reason)).toEqual(["owner assigns"]);
    expect(text).not.toContain(U.staffB);
  });
});
