import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// One canonical task, one shared status, on real PostgreSQL through the real routes.
// Tree: A→B→C (downstream) and A→X (sibling branch). A status change by any participant
// allowed to change it writes the single task row; every participant currently authorized
// reads the same column and completion; nobody else can read or change it; the status can
// only ever be a column of the task's own board; concurrent changes never leave the
// column and its completion time disagreeing.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  ctx: null as null | Record<string, unknown>,
  gate: null as null | { reached: () => void; wait: Promise<void> },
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
// A pause point inside PATCH, after it has read the task's current status.
vi.mock("@/lib/tasks/task-access", async (orig) => {
  const real = await orig<typeof import("@/lib/tasks/task-access")>();
  return {
    ...real,
    getTaskRelationshipContext: async (...args: Parameters<typeof real.getTaskRelationshipContext>) => {
      const g = h.gate;
      if (g) { h.gate = null; g.reached(); await g.wait; }
      return real.getTaskRelationshipContext(...args);
    },
  };
});

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
const EMAIL: Record<string, string> = {};
const W: Record<string, string> = {};
const COL: Record<string, string> = {};
let foreignColumn = "";

async function addUser(label: string, orgKey: string, role: string) {
  const id = crypto.randomUUID();
  EMAIL[label] = `${label}-${id.slice(0, 6)}@example.test`;
  await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${EMAIL[label]}, ${`Person ${label}`})`;
  await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[orgKey].orgId}, ${id}, ${role}, 'active', ${W[orgKey]})`;
  U[label] = id;
}
const ROLE: Record<string, [string, string]> = {};
function as(label: string) {
  const [orgKey, role] = ROLE[label];
  h.user = { id: U[label], email: `${label}@example.test` };
  h.ctx = { id: U[label], email: `${label}@example.test`, activeWorkspace: { id: W[orgKey], type: "organization", name: orgKey, slug: null, role, orgId: orgs[orgKey].orgId } };
}
const req = (body?: unknown, url = "http://x/api/tasks/t") => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL(url), url, headers: new Headers() }) as never;
const params = (taskId: string) => ({ params: Promise.resolve({ taskId }) });

/** A→B→C and A→X live (plus pending A→P, declined A→D); A assigns staffA, B assigns staffB, C assigns staffC. */
async function treeTask(title = "Canonical status task") {
  const taskId = await board.newTask(title);
  const ins = async (by: string, to: string, parent: string | null = null, status = "active") =>
    (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
      values (${taskId}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, ${status}) returning id`)[0].id as string;
  const AB = await ins("A", "B");
  const BC = await ins("B", "C", AB);
  const AX = await ins("A", "X");
  await ins("A", "P", null, "pending");
  await ins("A", "D", null, "declined");
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${U.staffA}, null, ${orgs.A.orgId})`;
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${U.staffB}, ${AB}, ${orgs.B.orgId})`;
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${U.staffC}, ${BC}, ${orgs.C.orgId})`;
  return { taskId, AB, BC, AX };
}

async function read(label: string, taskId: string) {
  as(label);
  const { GET } = await import("@/app/api/tasks/[taskId]/route");
  const res = (await GET(req(), params(taskId))) as Response;
  if (res.status !== 200) return { status: res.status };
  const body = await res.json();
  return { status: 200, columnId: body.task.columnId as string, done: body.task.completedAt != null };
}
async function patchStatus(label: string, taskId: string, columnId: string) {
  as(label);
  const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
  return ((await PATCH(req({ columnId }), params(taskId))) as Response).status;
}
async function move(label: string, taskId: string, toColumnId: string, boardId = board.boardId) {
  as(label);
  const { POST } = await import("@/app/api/tasks/move/route");
  return ((await POST(req({ boardId, taskId, toColumnId, newIndex: 0 }, "http://x/api/tasks/move"))) as Response).status;
}
const rowOf = async (taskId: string) => {
  const [r] = await db.raw`select t.column_id, t.completed_at, t.board_id, c.column_kind, c.board_id as column_board
    from tasks t join columns c on c.id = t.column_id where t.id = ${taskId}`;
  return r;
};
const taskCount = async (title: string) => Number((await db.raw`select count(*)::int as n from tasks where title = ${title}`)[0].n);

const AUTHORIZED = ["adminA", "staffA", "adminB", "staffB", "adminC", "adminX"];
const UNAUTHORIZED = ["adminP", "adminD", "adminY", "staffAUnassigned"];

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C", "X", "P", "D", "Y"]);
  for (const [s, t] of [["A", "B"], ["B", "C"], ["A", "X"], ["A", "P"], ["A", "D"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  W.A = board.workspaceId;
  COL.todo = board.columnId;
  await db.raw`update columns set position = 0 where id = ${COL.todo}`;
  COL.doing = (await db.raw`insert into columns (board_id, name, position, column_kind) values (${board.boardId}, 'In Progress', 1, 'active') returning id`)[0].id;
  COL.done = (await db.raw`insert into columns (board_id, name, position, column_kind) values (${board.boardId}, 'Done', 2, 'done') returning id`)[0].id;
  for (const k of ["B", "C", "X", "P", "D", "Y"]) W[k] = (await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${k}, ${orgs[k].orgId}) returning id`)[0].id;
  for (const k of ["A", "B", "C", "X", "P", "D", "Y"]) {
    U[`admin${k}`] = orgs[k].adminUserId;
    ROLE[`admin${k}`] = [k, "admin"];
    await db.raw`update memberships set workspace_id = ${W[k]} where org_id = ${orgs[k].orgId}`;
  }
  // B's own board: its columns must never become the status of A's task.
  const [bBoard] = await db.raw`insert into boards (name, workspace_id, org_id) values ('B board', ${W.B}, ${orgs.B.orgId}) returning id`;
  foreignColumn = (await db.raw`insert into columns (board_id, name, column_kind) values (${bBoard.id}, 'B Done', 'done') returning id`)[0].id;
  for (const [label, org, role] of [["staffA", "A", "member"], ["staffAUnassigned", "A", "member"], ["staffB", "B", "member"], ["viewerB", "B", "viewer"], ["staffC", "C", "member"]] as const) {
    await addUser(label, org, role);
    ROLE[label] = [org, role];
  }
});
afterAll(() => db.end());

describe("one status, seen the same by every authorized participant", () => {
  for (const actor of AUTHORIZED) {
    it(`${actor} changes Todo → In Progress → Done → Todo; every participant reads each step`, async () => {
      const title = `Canonical status by ${actor} ${crypto.randomUUID()}`;
      const { taskId } = await treeTask(title);
      for (const [col, done] of [[COL.doing, false], [COL.done, true], [COL.todo, false]] as const) {
        expect(await patchStatus(actor, taskId, col)).toBe(200);
        for (const viewer of AUTHORIZED) {
          expect(await read(viewer, taskId)).toEqual({ status: 200, columnId: col, done });
        }
      }
      expect(await taskCount(title)).toBe(1); // no copies
    });
  }

  it("the board-move route changes the same row, seen by owner, delegates and the sibling branch", async () => {
    const { taskId } = await treeTask();
    expect(await move("adminC", taskId, COL.done)).toBe(200);
    for (const viewer of AUTHORIZED) expect(await read(viewer, taskId)).toEqual({ status: 200, columnId: COL.done, done: true });
    expect(await move("adminA", taskId, COL.doing)).toBe(200);
    for (const viewer of AUTHORIZED) expect(await read(viewer, taskId)).toEqual({ status: 200, columnId: COL.doing, done: false });
  });

  it("a delegate-org viewer reads the same status and may change it (Decision B), nothing else", async () => {
    const { taskId, AB } = await treeTask();
    // Not assigned: a partner's viewer does not reach the shared task.
    expect((await read("viewerB", taskId)).status).toBe(404);
    await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${taskId}, ${U.viewerB}, ${AB}, ${orgs.B.orgId})`;
    expect(await patchStatus("adminC", taskId, COL.doing)).toBe(200);
    expect(await read("viewerB", taskId)).toEqual({ status: 200, columnId: COL.doing, done: false });
    expect(await patchStatus("viewerB", taskId, COL.done)).toBe(200);
    for (const viewer of AUTHORIZED) expect(await read(viewer, taskId)).toEqual({ status: 200, columnId: COL.done, done: true });
    expect(await move("viewerB", taskId, COL.doing)).toBe(200);
    expect((await rowOf(taskId)).column_id).toBe(COL.doing);
  });

  it("each org's task list shows the canonical column", async () => {
    const { taskId } = await treeTask();
    expect(await patchStatus("adminB", taskId, COL.doing)).toBe(200);
    const { GET } = await import("@/app/api/organizations/[orgId]/tasks/route");
    for (const [label, org] of [["adminA", "A"], ["adminB", "B"], ["adminC", "C"], ["adminX", "X"]] as const) {
      as(label);
      const res = (await GET(req(undefined, `http://x/api/organizations/${orgs[org].orgId}/tasks`), { params: Promise.resolve({ orgId: orgs[org].orgId }) })) as Response;
      const text = await res.text();
      const body = JSON.parse(text);
      const list = (body.tasks ?? []) as Array<{ id: string; columnName?: string; completedAt: string | null }>;
      const t = list.find((x) => x.id === taskId);
      expect(t, `${org} lists the task`).toBeTruthy();
      expect(t!.columnName).toBe("In Progress");
      expect(t!.completedAt).toBeNull();
    }
  });
});

describe("organization task list: only the caller org's own assignees", () => {
  const OWN: Record<string, string | null> = { A: "staffA", B: "staffB", C: "staffC", X: null };
  for (const org of ["A", "B", "C", "X"]) {
    it(`${org}'s list names only ${OWN[org] ?? "nobody"} — no other org's id, name or email`, async () => {
      const { taskId } = await treeTask();
      const { GET } = await import("@/app/api/organizations/[orgId]/tasks/route");
      as(`admin${org}`);
      const res = (await GET(req(undefined, `http://x/api/organizations/${orgs[org].orgId}/tasks`), { params: Promise.resolve({ orgId: orgs[org].orgId }) })) as Response;
      const text = await res.text();
      const t = (JSON.parse(text).tasks as Array<{ id: string; currentCollaborator: { userId: string; displayName: string } | null }>).find((x) => x.id === taskId);
      expect(t, `${org} lists the task`).toBeTruthy();
      const own = OWN[org];
      expect(t!.currentCollaborator?.userId ?? null).toBe(own ? U[own] : null);
      for (const other of ["staffA", "staffB", "staffC"].filter((x) => x !== own)) {
        expect(text).not.toContain(U[other]);
        expect(text).not.toContain(`Person ${other}`);
        expect(text).not.toContain(EMAIL[other]);
        expect(text).not.toContain(`${other}-`); // the email-derived fallback name
      }
    });
  }
});

describe("nobody else reads or changes the status", () => {
  for (const actor of UNAUTHORIZED) {
    it(`${actor}: cannot read, PATCH or move the status`, async () => {
      const { taskId } = await treeTask();
      expect((await read(actor, taskId)).status).not.toBe(200);
      expect([403, 404]).toContain(await patchStatus(actor, taskId, COL.done));
      expect([403, 404]).toContain(await move(actor, taskId, COL.done));
      expect((await rowOf(taskId)).column_id).toBe(COL.todo);
    });
  }

  it("after A revokes A→B, B and C lose the status; A and the sibling X keep seeing changes", async () => {
    const { taskId, AB } = await treeTask();
    as("adminA");
    const { POST } = await import("@/app/api/tasks/[taskId]/delegations/[delegationId]/revoke/route");
    expect(((await POST(req({}), { params: Promise.resolve({ taskId, delegationId: AB }) })) as Response).status).toBe(200);
    for (const gone of ["adminB", "staffB", "adminC"]) {
      expect((await read(gone, taskId)).status).not.toBe(200);
      expect([403, 404]).toContain(await patchStatus(gone, taskId, COL.done));
    }
    expect(await patchStatus("adminX", taskId, COL.done)).toBe(200);
    for (const viewer of ["adminA", "staffA", "adminX"]) expect(await read(viewer, taskId)).toEqual({ status: 200, columnId: COL.done, done: true });
  });
});

describe("the status is always a column of the task's own board", () => {
  it("PATCH refuses another board's column (control)", async () => {
    const { taskId } = await treeTask();
    expect(await patchStatus("adminB", taskId, foreignColumn)).toBe(400);
    expect((await rowOf(taskId)).column_id).toBe(COL.todo);
  });

  it("the board-move route refuses a column id that does not exist (tasks.column_id has no foreign key)", async () => {
    const { taskId } = await treeTask();
    expect(await move("adminB", taskId, crypto.randomUUID())).toBe(400);
    expect((await rowOf(taskId))?.column_id).toBe(COL.todo);
  });

  it("the board-move route refuses another board's column", async () => {
    const { taskId } = await treeTask();
    expect(await move("adminB", taskId, foreignColumn)).toBe(400);
    const r = await rowOf(taskId);
    expect(r.column_id).toBe(COL.todo);
    expect(r.column_board).toBe(r.board_id);
    expect(r.completed_at).toBeNull();
  });
});

describe("concurrent status changes keep column and completion consistent", () => {
  const consistent = (r: Record<string, any>) =>
    r.column_board === r.board_id && (r.column_kind === "done") === (r.completed_at !== null);

  it("a PATCH that read 'Done' and is paused, while another org moves the task to Todo, cannot leave a done-less Done", async () => {
    const { taskId } = await treeTask();
    expect(await patchStatus("adminA", taskId, COL.done)).toBe(200);
    let reached!: () => void;
    let release!: () => void;
    const atGate = new Promise<void>((r) => (reached = r));
    h.gate = { reached, wait: new Promise<void>((r) => (release = r)) };
    // B re-sends 'Done' (what its screen shows); it reads the current row, then pauses.
    const pending = (async () => {
      as("adminA");
      const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
      return ((await PATCH(req({ columnId: COL.done, priority: "high" }), params(taskId))) as Response).status;
    })();
    await atGate;
    expect(await move("adminC", taskId, COL.todo)).toBe(200);
    release();
    expect(await pending).toBe(200);
    const r = await rowOf(taskId);
    expect(consistent(r), JSON.stringify(r)).toBe(true);
  });

  it("a PATCH that read 'Todo' and is paused, while another org moves the task to Done, cannot leave a completed Todo", async () => {
    const { taskId } = await treeTask();
    let reached!: () => void;
    let release!: () => void;
    const atGate = new Promise<void>((r) => (reached = r));
    h.gate = { reached, wait: new Promise<void>((r) => (release = r)) };
    const pending = (async () => {
      as("adminA");
      const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
      return ((await PATCH(req({ columnId: COL.todo, priority: "low" }), params(taskId))) as Response).status;
    })();
    await atGate;
    expect(await move("adminX", taskId, COL.done)).toBe(200);
    release();
    expect(await pending).toBe(200);
    const r = await rowOf(taskId);
    expect(r.column_id).toBe(COL.todo);
    expect(consistent(r), JSON.stringify(r)).toBe(true);
  });

  it("a PATCH that changes only the priority never writes back the status it read (paused while another org moves to Done)", async () => {
    const { taskId } = await treeTask();
    let reached!: () => void;
    let release!: () => void;
    const atGate = new Promise<void>((r) => (reached = r));
    h.gate = { reached, wait: new Promise<void>((r) => (release = r)) };
    const pending = (async () => {
      as("adminA");
      const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
      return ((await PATCH(req({ priority: "urgent" }), params(taskId))) as Response).status;
    })();
    await atGate;
    expect(await move("adminX", taskId, COL.done)).toBe(200);
    release();
    expect(await pending).toBe(200);
    const r = await rowOf(taskId);
    expect(r.column_id).toBe(COL.done); // the move is not undone
    expect(consistent(r), JSON.stringify(r)).toBe(true);
  });

  it("a move by one org waits for a PATCH holding the board lock, and the final row is consistent", async () => {
    const { taskId } = await treeTask();
    let reached!: () => void;
    let release!: () => void;
    const atGate = new Promise<void>((r) => (reached = r));
    // Pause PATCH after its read; the competing move runs to completion meanwhile.
    h.gate = { reached, wait: new Promise<void>((r) => (release = r)) };
    const pending = (async () => {
      as("adminC");
      const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
      return ((await PATCH(req({ columnId: COL.done }), params(taskId))) as Response).status;
    })();
    await atGate;
    expect(await move("adminA", taskId, COL.doing)).toBe(200);
    release();
    expect(await pending).toBe(200);
    const r = await rowOf(taskId);
    expect(r.column_id).toBe(COL.done); // the later write wins, as one canonical row
    expect(consistent(r), JSON.stringify(r)).toBe(true);
  });

  it("stress: 40 rounds of concurrent PATCH and move from different orgs never desynchronize column and completion", async () => {
    const { taskId } = await treeTask();
    const cols = [COL.todo, COL.doing, COL.done];
    for (let i = 0; i < 40; i++) {
      const a = cols[i % 3];
      const b = cols[(i + 1) % 3];
      // Different users concurrently: bind each call's identity before it starts.
      const runPatch = (async () => { as("adminB"); const { PATCH } = await import("@/app/api/tasks/[taskId]/route"); return PATCH(req({ columnId: a }), params(taskId)); })();
      const runMove = (async () => { as("adminX"); const { POST } = await import("@/app/api/tasks/move/route"); return POST(req({ boardId: board.boardId, taskId, toColumnId: b, newIndex: 0 }, "http://x/api/tasks/move")); })();
      await Promise.allSettled([runPatch, runMove]);
      const r = await rowOf(taskId);
      expect(consistent(r), `round ${i}: ${JSON.stringify(r)}`).toBe(true);
    }
  });
});
