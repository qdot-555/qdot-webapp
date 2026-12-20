import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Collaboration Stage 1 — collaborator permissions on real PostgreSQL, through the real routes.
// Tree: A→B→C and A→X. Delegates (any authorized role, viewers included) may change the shared
// status; delegate writers may also manage their own org's assignees with a handoff note.
// Priority, due date, estimates, description, title and customers stay read-only for every
// delegate. Owner-org and legacy-collaborator permissions are unchanged. Mixed requests are
// refused whole. Handoff attachments are readable only by the org whose entry holds them.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  ctx: null as null | Record<string, unknown>,
}));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => h.user,
  getUserContext: async () => h.ctx,
}));
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));
vi.mock("@/lib/files/index-writer", () => ({
  deleteExplorerEntriesForTask: async () => {}, indexAttachmentsAfterCommit: async () => {}, syncExplorerForTaskCustomers: async () => {},
}));
// Storage is outside this test: a download that passes authorization redirects to a marker URL.
vi.mock("@/lib/storage/resolver", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveReadAdapter: async () => ({ createDownload: async () => ({ kind: "redirect", url: "https://storage.example.test/ok" }) }),
}));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const W: Record<string, string> = {};
const ROLE: Record<string, [string, string]> = {};
const COL: Record<string, string> = {};

async function addUser(label: string, orgKey: string, role: string) {
  const id = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`}, ${`Person ${label}`})`;
  await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[orgKey].orgId}, ${id}, ${role}, 'active', ${W[orgKey]})`;
  U[label] = id;
  ROLE[label] = [orgKey, role];
}
function as(label: string) {
  const [orgKey, role] = ROLE[label];
  h.user = { id: U[label], email: `${label}@example.test` };
  h.ctx = { id: U[label], email: `${label}@example.test`, activeWorkspace: { id: W[orgKey], type: "organization", name: orgKey, slug: null, role, orgId: orgs[orgKey].orgId } };
}
const req = (body?: unknown, url = "http://x/api/tasks/t") => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL(url), url, headers: new Headers() }) as never;
const params = (taskId: string) => ({ params: Promise.resolve({ taskId }) });

/**
 * A→B→C and A→X live; A assigns staffA and legacyA, B assigns staffB and viewerB, C assigns
 * viewerC. A partner's members and viewers reach a shared task only when assigned (memberB is not).
 */
async function treeTask() {
  const taskId = await board.newTask(`Permissions task ${crypto.randomUUID()}`);
  await db.raw`update tasks set priority = 'medium', description = '<p>Original notes</p>', original_estimate_minutes = 60, remaining_estimate_minutes = 30 where id = ${taskId}`;
  const ins = async (by: string, to: string, parent: string | null = null) =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, 'active') returning id`)[0].id as string;
  const AB = await ins("A", "B");
  const BC = await ins("B", "C", AB);
  const AX = await ins("A", "X");
  for (const [user, edge, org] of [
    ["staffA", null, "A"], ["legacyA", null, "A"], ["aViewer", null, "A"],
    ["staffB", AB, "B"], ["viewerB", AB, "B"], ["viewerC", BC, "C"],
  ] as const) {
    await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${U[user]}, ${edge}, ${orgs[org].orgId})`;
  }
  return { taskId, AB, BC, AX };
}
const rowOf = async (taskId: string) =>
  (await db.raw`select column_id, priority, due_date, original_estimate_minutes, remaining_estimate_minutes, description, title from tasks where id = ${taskId}`)[0];

async function getTask(label: string, taskId: string) {
  as(label);
  const { GET } = await import("@/app/api/tasks/[taskId]/route");
  const res = (await GET(req(), params(taskId))) as Response;
  return { status: res.status, body: res.status === 200 ? await res.json() : null };
}
async function patch(label: string, taskId: string, body: Record<string, unknown>) {
  as(label);
  const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
  return ((await PATCH(req(body), params(taskId))) as Response).status;
}
async function move(label: string, taskId: string, toColumnId: string) {
  as(label);
  const { POST } = await import("@/app/api/tasks/move/route");
  return ((await POST(req({ boardId: board.boardId, taskId, toColumnId, newIndex: 0 }, "http://x/api/tasks/move"))) as Response).status;
}

const OWNER_SET = ["assigneeUserIds", "columnId", "customerIds", "delegationAttachments", "delegationReason", "description", "descriptionAttachments", "dueDate", "originalEstimateMinutes", "priority", "remainingEstimateMinutes", "title"];
const COLLABORATOR_SET = ["assigneeUserIds", "columnId", "delegationAttachments", "delegationReason"];
const STATUS_ONLY = ["columnId"];
const EXPECTED: Record<string, string[] | "no access"> = {
  adminA: OWNER_SET,
  staffA: OWNER_SET, // assigned owner-org member
  aViewer: [], // owner-org viewer: read only (unchanged)
  legacyA: COLLABORATOR_SET, // legacy collaborator membership in A keeps its narrow set
  aUnassigned: "no access",
  adminB: COLLABORATOR_SET,
  memberB: "no access", // a partner's member who is not assigned to the shared task
  staffB: COLLABORATOR_SET, // assigned delegate member
  viewerB: STATUS_ONLY, // assigned delegate viewer
  adminC: COLLABORATOR_SET, // downstream delegate
  viewerC: STATUS_ONLY, // assigned downstream viewer
  adminX: COLLABORATOR_SET, // sibling branch
  adminY: "no access", // unrelated org
};
const DELEGATES = ["adminB", "staffB", "viewerB", "adminC", "viewerC", "adminX"];
const READ_ONLY_FOR_DELEGATES: Array<[string, unknown]> = [
  ["priority", "urgent"],
  ["dueDate", "2026-12-24"],
  ["originalEstimateMinutes", 999],
  ["remainingEstimateMinutes", 1],
  ["description", "<p>Rewritten by a delegate</p>"],
  ["title", "Renamed by a delegate"],
  ["customerIds", []],
];

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C", "X", "Y"]);
  for (const [s, t] of [["A", "B"], ["B", "C"], ["A", "X"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  W.A = board.workspaceId;
  COL.todo = board.columnId;
  COL.doing = (await db.raw`insert into columns (board_id, name, position, column_kind) values (${board.boardId}, 'In Progress', 1, 'active') returning id`)[0].id;
  COL.done = (await db.raw`insert into columns (board_id, name, position, column_kind) values (${board.boardId}, 'Done', 2, 'done') returning id`)[0].id;
  for (const k of ["B", "C", "X", "Y"]) W[k] = (await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${k}, ${orgs[k].orgId}) returning id`)[0].id;
  for (const k of ["A", "B", "C", "X", "Y"]) {
    U[`admin${k}`] = orgs[k].adminUserId;
    ROLE[`admin${k}`] = [k, "admin"];
    await db.raw`update memberships set workspace_id = ${W[k]} where org_id = ${orgs[k].orgId}`;
  }
  for (const [label, org, role] of [
    ["staffA", "A", "member"], ["aUnassigned", "A", "member"], ["aViewer", "A", "viewer"], ["legacyA", "A", "collaborator"],
    ["memberB", "B", "member"], ["staffB", "B", "member"], ["viewerB", "B", "viewer"], ["viewerC", "C", "viewer"],
  ] as const) await addUser(label, org, role);
});
afterAll(() => db.end());

describe("the editable fields each caller is told about", () => {
  for (const [label, expected] of Object.entries(EXPECTED)) {
    it(`${label}: ${expected === "no access" ? "no access" : expected.join(", ") || "nothing"}`, async () => {
      const { taskId } = await treeTask();
      const r = await getTask(label, taskId);
      if (expected === "no access") {
        expect(r.status).toBe(404);
        expect([403, 404]).toContain(await patch(label, taskId, { columnId: COL.done }));
        return;
      }
      expect(r.status).toBe(200);
      expect([...r.body.editableFields].sort()).toEqual([...expected].sort());
    });
  }
});

describe("every authorized delegate may change the shared status", () => {
  for (const label of DELEGATES) {
    it(`${label}: PATCH and board move change the one task row`, async () => {
      const { taskId } = await treeTask();
      expect(await patch(label, taskId, { columnId: COL.doing })).toBe(200);
      expect((await rowOf(taskId)).column_id).toBe(COL.doing);
      expect(await move(label, taskId, COL.done)).toBe(200);
      expect((await rowOf(taskId)).column_id).toBe(COL.done);
      // Everyone authorized reads the same status.
      for (const viewer of ["adminA", "staffA", "adminB", "viewerB", "adminC", "adminX"]) {
        expect((await getTask(viewer, taskId)).body.task.columnId).toBe(COL.done);
      }
    });
  }

  it("the owner-org viewer still cannot change status (unchanged)", async () => {
    const { taskId } = await treeTask();
    expect(await patch("aViewer", taskId, { columnId: COL.done })).toBe(403);
    expect((await rowOf(taskId)).column_id).toBe(COL.todo);
  });
});

describe("read-only task fields for every delegate", () => {
  for (const label of DELEGATES) {
    for (const [field, value] of READ_ONLY_FOR_DELEGATES) {
      it(`${label}: ${field} is refused and nothing changes`, async () => {
        const { taskId } = await treeTask();
        const before = await rowOf(taskId);
        expect(await patch(label, taskId, { [field]: value })).toBe(403);
        expect(await rowOf(taskId)).toEqual(before);
      });
    }
  }

  for (const label of ["adminB", "viewerB", "adminC"]) {
    it(`${label}: a mixed status + priority request is refused whole`, async () => {
      const { taskId } = await treeTask();
      const before = await rowOf(taskId);
      expect(await patch(label, taskId, { columnId: COL.done, priority: "urgent" })).toBe(403);
      expect(await rowOf(taskId)).toEqual(before);
    });
  }

  it("legacy collaborator in A: status yes, priority and description no (unchanged)", async () => {
    const { taskId } = await treeTask();
    expect(await patch("legacyA", taskId, { priority: "urgent" })).toBe(403);
    expect(await patch("legacyA", taskId, { description: "<p>x</p>" })).toBe(403);
    expect(await patch("legacyA", taskId, { columnId: COL.done })).toBe(200);
  });

  it("owner-org writers keep every field (unchanged)", async () => {
    const { taskId } = await treeTask();
    expect(await patch("staffA", taskId, { priority: "urgent", dueDate: "2026-12-24", originalEstimateMinutes: 120, description: "<p>Owner notes</p>", title: "Owner title" })).toBe(200);
    const r = await rowOf(taskId);
    expect(r.priority).toBe("urgent");
    expect(r.title).toBe("Owner title");
  });
});

describe("own-organization assignees and handoff notes", () => {
  it("a delegate writer manages its own org's assignees with a handoff note, private to its org", async () => {
    const { taskId } = await treeTask();
    expect(await patch("staffB", taskId, { assigneeUserIds: [U.staffB, U.memberB], delegationReason: "Handing the site visit to two of us" })).toBe(200);
    const b = await getTask("adminB", taskId);
    expect(b.body.task.assignees.map((a: { userId: string }) => a.userId).sort()).toEqual([U.memberB, U.staffB].sort());
    const a = await getTask("adminA", taskId);
    expect(JSON.stringify(a.body)).not.toContain(U.memberB);
    as("adminB");
    const { GET: hist } = await import("@/app/api/tasks/[taskId]/delegation-history/route");
    const bHist = JSON.stringify(await ((await hist(req(), params(taskId))) as Response).json());
    expect(bHist).toContain("Handing the site visit to two of us");
    as("adminA");
    const aHist = JSON.stringify(await ((await hist(req(), params(taskId))) as Response).json());
    expect(aHist).not.toContain("Handing the site visit");
  });

  it("a delegate cannot assign another org's person (S5, unchanged)", async () => {
    const { taskId } = await treeTask();
    expect(await patch("adminB", taskId, { assigneeUserIds: [U.staffB, U.staffA] })).toBe(400);
  });

  it("a delegate viewer cannot change assignees", async () => {
    const { taskId } = await treeTask();
    expect(await patch("viewerB", taskId, { assigneeUserIds: [U.viewerB] })).toBe(403);
  });
});

describe("description files stay owner-only; handoff files stay with their org", () => {
  const formReq = () => ({ formData: async () => new FormData(), headers: new Headers(), url: "http://x", nextUrl: new URL("http://x") }) as never;

  for (const label of ["adminB", "memberB", "viewerB", "adminC"]) {
    it(`${label}: cannot upload or delete description files`, async () => {
      const { taskId } = await treeTask();
      as(label);
      const { POST } = await import("@/app/api/tasks/[taskId]/description-upload/route");
      expect([403, 404]).toContain(((await POST(formReq(), params(taskId))) as Response).status);
      const [hist] = await db.raw`insert into task_description_history (task_id, edited_by_user_id, previous_text, next_text) values (${taskId}, ${U.adminA}, '', '<p>x</p>') returning id`;
      const [att] = await db.raw`insert into task_description_attachment (description_history_id, storage_path, file_name, size_bytes, uploaded_by_user_id) values (${hist.id}, 'p/x.pdf', 'spec.pdf', 10, ${U.adminA}) returning id`;
      const { DELETE } = await import("@/app/api/tasks/[taskId]/description-attachments/[attachmentId]/route");
      expect([403, 404]).toContain(((await DELETE(req(), { params: Promise.resolve({ taskId, attachmentId: att.id }) })) as Response).status);
      expect((await db.raw`select count(*)::int n from task_description_attachment where id = ${att.id}`)[0].n).toBe(1);
    });
  }

  async function handoffAttachment(taskId: string, byUser: string) {
    const [hist] = await db.raw`insert into task_delegation_history (task_id, from_assignee_user_ids, to_assignee_user_ids, delegated_by_user_id, reason)
      values (${taskId}, ${[]}::uuid[], ${[]}::uuid[], ${U[byUser]}, 'handoff') returning id`;
    const [att] = await db.raw`insert into task_delegation_attachment (delegation_history_id, storage_path, file_name, size_bytes, uploaded_by_user_id)
      values (${hist.id}, ${`p/${crypto.randomUUID()}.pdf`}, 'handoff.pdf', 10, ${U[byUser]}) returning id`;
    return att.id as string;
  }
  async function download(label: string, taskId: string, attachmentId: string) {
    as(label);
    const { GET } = await import("@/app/api/tasks/[taskId]/delegation-attachments/[attachmentId]/route");
    return ((await GET(req(undefined, "http://x/a"), { params: Promise.resolve({ taskId, attachmentId }) })) as Response).status;
  }

  it("each org downloads only the handoff files on its own entries (guessed ids are not found)", async () => {
    const { taskId } = await treeTask();
    const ownerFile = await handoffAttachment(taskId, "adminA");
    const bFile = await handoffAttachment(taskId, "adminB");
    const cFile = await handoffAttachment(taskId, "adminC");
    expect(await download("adminA", taskId, ownerFile)).toBe(307);
    expect(await download("adminB", taskId, bFile)).toBe(307);
    expect(await download("staffB", taskId, bFile)).toBe(307); // assigned member of B
    expect(await download("memberB", taskId, bFile)).toBe(404); // B member not assigned to the task
    expect(await download("adminB", taskId, ownerFile)).toBe(404);
    expect(await download("adminB", taskId, cFile)).toBe(404);
    expect(await download("adminA", taskId, bFile)).toBe(404);
    expect(await download("adminX", taskId, bFile)).toBe(404);
    expect(await download("adminC", taskId, bFile)).toBe(404);
    expect(await download("adminY", taskId, bFile)).toBe(404);
    expect(await download("adminB", taskId, crypto.randomUUID())).toBe(404);
  });

  it("after revocation the delegate cannot download even its own org's handoff files", async () => {
    const { taskId, AB } = await treeTask();
    const bFile = await handoffAttachment(taskId, "adminB");
    as("adminA");
    const { POST } = await import("@/app/api/tasks/[taskId]/delegations/[delegationId]/revoke/route");
    expect(((await POST(req({}), { params: Promise.resolve({ taskId, delegationId: AB }) })) as Response).status).toBe(200);
    expect(await download("adminB", taskId, bFile)).toBe(404);
  });

  // Uploads of handoff and conversation files by delegates stay refused in this stage
  // (storage placement and the conversation audience model need a product decision).
  for (const route of ["delegation-upload", "conversation/upload"]) {
    it(`${route}: delegates are refused (unchanged, pending decision)`, async () => {
      const { taskId } = await treeTask();
      as("adminB");
      const { POST } = await import(`@/app/api/tasks/[taskId]/${route}/route`);
      expect([403, 404]).toContain(((await POST(formReq(), params(taskId))) as Response).status);
    });
  }
});
