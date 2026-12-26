import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Collaboration Stage 5 — the delegated board projection (/collaborations/board/:boardId), on
// real PostgreSQL. A collaborator sees the owner board's workflow columns under a neutral title,
// holding only the tasks live-delegated to its active organization. The projection stores
// nothing: cards are the canonical task rows, and a status change is the canonical one.
//
// Board 1 (A's):  t1  A→B→C, A→X       t2  A→B            t3  A only (confidential)
//                 t4  A→X              t5  A→B revoked     t6  A→S revoked → S→B ("active", stale)
// Board 2 (A's):  t7  A→B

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
vi.mock("@/lib/email", () => ({ sendTaskEscalationEmail: async () => {} }));

const BOARD_NAME = "Acme Private Pipeline Board";
const RUN = crypto.randomUUID().slice(0, 8);
const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
let board2 = "";
const U: Record<string, string> = {};
const W: Record<string, string> = {};
const ROLE: Record<string, [string, string]> = {};
const T: Record<string, string> = {};
const E: Record<string, string> = {};
const COL: Record<string, string> = {};

function as(label: string) {
  const [orgKey, role] = ROLE[label];
  h.user = { id: U[label], email: `${label}@example.test` };
  h.ctx = { id: U[label], email: `${label}@example.test`, activeWorkspace: { id: W[orgKey], type: "organization", name: `Org ${orgKey}`, slug: null, role, orgId: orgs[orgKey].orgId } };
}
const req = (body?: unknown) => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL("http://x/api"), url: "http://x/api", headers: new Headers() }) as never;
const nameOf = (id: string) => Object.keys(T).find((k) => T[k] === id) ?? id;

async function projection(label: string, boardId = board.boardId) {
  as(label);
  const { loadDelegatedBoardProjection } = await import("@/lib/tasks/delegated-board");
  const { db: store } = await import("@/data/store");
  const [orgKey] = ROLE[label];
  return loadDelegatedBoardProjection(store, { userId: U[label], callerOrgId: orgs[orgKey].orgId, boardId });
}
async function page(label: string, boardId: string, task?: string) {
  as(label);
  const { default: Page } = await import("@/app/collaborations/board/[boardId]/page");
  return (await Page({ params: Promise.resolve({ boardId }), searchParams: Promise.resolve(task ? { task } : {}) })) as { props: Record<string, any> };
}

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C", "X", "S", "Y"]);
  for (const [s, t] of [["A", "B"], ["B", "C"], ["A", "X"], ["A", "S"], ["S", "B"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  W.A = board.workspaceId;
  await db.raw`update boards set name = ${BOARD_NAME} where id = ${board.boardId}`;
  COL.todo = board.columnId;
  await db.raw`update columns set position = 0 where id = ${COL.todo}`;
  COL.doing = (await db.raw`insert into columns (board_id, name, position, column_kind) values (${board.boardId}, 'In Progress', 1, 'active') returning id`)[0].id;
  COL.done = (await db.raw`insert into columns (board_id, name, position, column_kind) values (${board.boardId}, 'Done', 2, 'done') returning id`)[0].id;
  const [b2] = await db.raw`insert into boards (name, workspace_id, org_id) values ('Acme Second Board', ${W.A}, ${orgs.A.orgId}) returning id`;
  board2 = b2.id;
  const [b2col] = await db.raw`insert into columns (board_id, name) values (${board2}, 'Todo') returning id`;
  for (const k of ["B", "C", "X", "S", "Y"]) W[k] = (await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${`Org ${k} WS`}, ${orgs[k].orgId}) returning id`)[0].id;
  for (const k of ["A", "B", "C", "X", "S", "Y"]) {
    U[`admin${k}`] = orgs[k].adminUserId;
    ROLE[`admin${k}`] = [k, "admin"];
    await db.raw`update memberships set workspace_id = ${W[k]} where org_id = ${orgs[k].orgId}`;
  }
  const member = async (label: string, org: string, role: string) => {
    const id = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`}, ${`Person ${label}`})`;
    await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs[org].orgId}, ${id}, ${role}, 'active', ${W[org]})`;
    U[label] = id;
    ROLE[label] = [org, role];
  };
  await member("staffA", "A", "member");
  await member("viewerB", "B", "viewer");
  await member("staffB", "B", "member");
  await member("otherB", "B", "member"); // assigned to nothing shared

  for (const k of ["t1", "t2", "t3", "t4", "t5", "t6"]) T[k] = await board.newTask(`Projection ${k} ${RUN}`);
  T.t7 = (await db.raw`insert into tasks (board_id, column_id, title, org_id, workspace_id) values (${board2}, ${b2col.id}, ${`Projection t7 ${RUN}`}, ${orgs.A.orgId}, ${W.A}) returning id`)[0].id;
  const ins = async (key: string, task: string, by: string, to: string, parent: string | null, status = "active", revoked = false) => {
    E[key] = (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status, revoked_at)
      values (${T[task]}, ${parent}, ${orgs[by].orgId}, ${orgs[to].orgId}, ${U.adminA}, ${status}, ${revoked ? new Date() : null}) returning id`)[0].id;
  };
  await ins("t1AB", "t1", "A", "B", null);
  await ins("t1BC", "t1", "B", "C", E.t1AB);
  await ins("t1AX", "t1", "A", "X", null);
  await ins("t2AB", "t2", "A", "B", null);
  await ins("t4AX", "t4", "A", "X", null);
  await ins("t5AB", "t5", "A", "B", null, "revoked", true);
  await ins("t6AS", "t6", "A", "S", null, "revoked", true);
  await ins("t6SB", "t6", "S", "B", E.t6AS);
  await ins("t7AB", "t7", "A", "B", null);
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${T.t1}, ${U.staffA}, null, ${orgs.A.orgId})`;
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${T.t1}, ${U.staffB}, ${E.t1AB}, ${orgs.B.orgId})`;
  // A partner's members and viewers reach a shared task only when assigned to it.
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${T.t2}, ${U.staffB}, ${E.t2AB}, ${orgs.B.orgId})`;
  await db.raw`insert into task_assignees (task_id, user_id, delegation_id, source_org_id) values (${T.t2}, ${U.viewerB}, ${E.t2AB}, ${orgs.B.orgId})`;
});
afterAll(() => db.end());

describe("only the collaborator's live-delegated tasks of that board, under the board's workflow", () => {
  const CASES: Array<[string, string[]]> = [
    ["adminB", ["t1", "t2"]],
    ["viewerB", ["t2"]], // assigned to t2 only
    ["staffB", ["t1", "t2"]],
    ["adminC", ["t1"]],
    ["adminX", ["t1", "t4"]],
  ];
  for (const [label, expected] of CASES) {
    it(`${label}: ${expected.join(", ")}`, async () => {
      const p = await projection(label);
      expect(p).not.toBeNull();
      expect(p!.tasks.map((t) => nameOf(t.id)).sort()).toEqual(expected);
      expect(p!.columns.map((c) => c.name)).toEqual(["Todo", "In Progress", "Done"]);
      expect(p!.title).toBe("Delegated tasks");
      const text = JSON.stringify(p);
      expect(text).not.toContain(BOARD_NAME);
      expect(text).not.toContain("Projection t3");
      expect(text).not.toContain("Projection t7");
      expect(text).not.toContain(U.staffA); // no owner-org people
      if (label !== "adminB" && label !== "viewerB" && label !== "staffB") expect(text).not.toContain(U.staffB);
    });
  }

  it("a delegate's cards carry only its own org's assignees", async () => {
    const p = await projection("adminB");
    const t1 = p!.tasks.find((t) => t.id === T.t1)!;
    expect(t1.assignees.map((a) => a.userId)).toEqual([U.staffB]);
    const c = await projection("adminC");
    expect(c!.tasks.find((t) => t.id === T.t1)!.assignees).toEqual([]);
  });

  it("each card names the collaborator's own upstream organization", async () => {
    expect((await projection("adminB"))!.tasks.find((t) => t.id === T.t1)!.upstreamName).toBe("Org A");
    expect((await projection("adminC"))!.tasks.find((t) => t.id === T.t1)!.upstreamName).toBe("Org B");
  });

  for (const label of ["adminY", "adminS", "adminA"]) {
    it(`${label}: no projection of board 1`, async () => {
      expect(await projection(label)).toBeNull();
    });
  }

  it("board 2 projects only t7 for B, and nothing for C", async () => {
    expect((await projection("adminB", board2))!.tasks.map((t) => nameOf(t.id))).toEqual(["t7"]);
    expect(await projection("adminC", board2)).toBeNull();
  });

  it("a partner member assigned to nothing shared sees no board", async () => {
    expect(await projection("otherB")).toBeNull();
  });

  it("a made-up or malformed board id", async () => {
    expect(await projection("adminB", crypto.randomUUID())).toBeNull();
    expect(await projection("adminB", "not-a-uuid")).toBeNull();
  });
});

describe("one canonical task behind every projection", () => {
  it("a status change from B's projection is the status A's board, C's and X's projections show", async () => {
    as("staffB");
    const { PATCH } = await import("@/app/api/tasks/[taskId]/route");
    expect(((await PATCH(req({ columnId: COL.done }), { params: Promise.resolve({ taskId: T.t1 }) })) as Response).status).toBe(200);
    for (const label of ["adminB", "adminC", "adminX"]) {
      const card = (await projection(label))!.tasks.find((t) => t.id === T.t1)!;
      expect(card.columnId).toBe(COL.done);
      expect(card.completedAt).not.toBeNull();
    }
    const [row] = await db.raw`select column_id from tasks where id = ${T.t1}`;
    expect(row.column_id).toBe(COL.done);
    expect((await db.raw`select count(*)::int n from tasks where title = ${`Projection t1 ${RUN}`}`)[0].n).toBe(1);
    expect(((await PATCH(req({ columnId: COL.todo }), { params: Promise.resolve({ taskId: T.t1 }) })) as Response).status).toBe(200);
  });

  it("revoking A→B on t1 removes it from B's and C's projections; X's branch keeps it", async () => {
    as("adminA");
    const { POST } = await import("@/app/api/tasks/[taskId]/delegations/[delegationId]/revoke/route");
    expect(((await POST(req({}), { params: Promise.resolve({ taskId: T.t1, delegationId: E.t1AB }) })) as Response).status).toBe(200);
    expect((await projection("adminB"))!.tasks.map((t) => nameOf(t.id))).toEqual(["t2"]);
    expect(await projection("adminC")).toBeNull();
    expect((await projection("adminX"))!.tasks.map((t) => nameOf(t.id)).sort()).toEqual(["t1", "t4"]);
  });
});

describe("the projected board page", () => {
  it("renders the board, with the selected task's panel data for a direct link", async () => {
    const el = await page("adminB", board.boardId, T.t2);
    expect(el.props.tasks.map((t: { id: string }) => t.id)).toContain(T.t2);
    const panel = el.props.initialPanel;
    expect(panel.task.id).toBe(T.t2);
    expect(panel.boardName).toBe("Delegated tasks");
    expect(panel.editableFields).toEqual(expect.arrayContaining(["columnId"]));
    expect(JSON.stringify(panel)).not.toContain(BOARD_NAME);
  });

  // The panel API opens tasks from the board without a page navigation: the page's own checks.
  async function panelApi(label: string, taskId: string, boardId = board.boardId) {
    as(label);
    const { GET } = await import("@/app/api/collaborations/board/[boardId]/tasks/[taskId]/route");
    const res = (await GET(req(), { params: Promise.resolve({ boardId, taskId }) })) as Response;
    return { status: res.status, body: await res.json() };
  }

  it("panel API: the delegate gets exactly the page's panel data", async () => {
    const r = await panelApi("adminB", T.t2);
    expect(r.status).toBe(200);
    const el = await page("adminB", board.boardId, T.t2);
    expect(r.body.panel).toEqual(JSON.parse(JSON.stringify(el.props.initialPanel)));
    expect(JSON.stringify(r.body)).not.toContain(BOARD_NAME);
  });

  it("panel API: tasks outside the projection, other boards, unrelated orgs and the owner's members get not found", async () => {
    for (const t of [T.t3, T.t7, T.t5, T.t6, crypto.randomUUID(), "not-a-uuid"]) {
      expect((await panelApi("adminB", t)).status, nameOf(t)).toBe(404);
    }
    expect((await panelApi("adminB", T.t7, board2)).status).toBe(200); // the same task on its own board
    for (const label of ["adminY", "adminS"]) expect((await panelApi(label, T.t2)).status, label).toBe(404);
    const owner = await panelApi("adminA", T.t2);
    expect(owner.status).toBe(404);
    expect(owner.body.useBoard).toBe(`/board/${board.boardId}?task=${T.t2}`);
    expect(JSON.stringify(owner.body)).not.toContain("panel");
  });

  it("without a selected task, renders the board alone", async () => {
    const el = await page("adminB", board.boardId);
    expect(el.props.tasks.map((t: { id: string }) => t.id)).toContain(T.t2);
    expect(el.props.title).toBe("Delegated tasks");
  });

  it("a task outside the projection (confidential, other board, revoked) is not found", async () => {
    for (const t of [T.t3, T.t7, T.t5, T.t6, crypto.randomUUID()]) {
      const el = await page("adminB", board.boardId, t);
      expect(el.props.reason).toBe("not_found");
      expect(JSON.stringify(el.props)).not.toContain("Projection t3");
    }
  });

  it("no projection: not found", async () => {
    for (const label of ["adminY", "adminS"]) {
      const el = await page(label, board.boardId);
      expect(el.props.reason).toBe("not_found");
      expect(JSON.stringify(el.props)).not.toContain(BOARD_NAME);
    }
  });

  it("the owner opening a projection URL goes to its real board", async () => {
    await expect(page("adminA", board.boardId, T.t2)).rejects.toMatchObject({
      digest: expect.stringContaining(`/board/${board.boardId}?task=${T.t2}`),
    });
  });
});

describe("entry points open the projection, not a standalone page", () => {
  it("/board/:id?task= for a collaborator (not a member of the owner's workspace) redirects to the projection", async () => {
    as("adminB");
    const { default: BoardPage } = await import("@/app/board/[boardId]/page");
    await expect(
      BoardPage({ params: Promise.resolve({ boardId: board.boardId }), searchParams: Promise.resolve({ task: T.t2 }) } as never)
    ).rejects.toMatchObject({ digest: expect.stringContaining(`/collaborations/board/${board.boardId}?task=${T.t2}`) });
  });

  it("/board/:id without a task, for a collaborator with delegated tasks there, redirects to the projection", async () => {
    as("adminB");
    const { default: BoardPage } = await import("@/app/board/[boardId]/page");
    await expect(
      BoardPage({ params: Promise.resolve({ boardId: board.boardId }), searchParams: Promise.resolve({}) } as never)
    ).rejects.toMatchObject({ digest: expect.stringContaining(`/collaborations/board/${board.boardId}`) });
  });

  it("an unrelated org opening the owner's board URL still gets no access", async () => {
    as("adminY");
    const { default: BoardPage } = await import("@/app/board/[boardId]/page");
    const el = (await BoardPage({ params: Promise.resolve({ boardId: board.boardId }), searchParams: Promise.resolve({ task: T.t2 }) } as never)) as { props: Record<string, any> };
    expect(["no_access", "not_found"]).toContain(el.props.reason);
  });
});

describe("follow-up: three-column workflow, placement and moves through the projection", () => {
  it("columns follow the owner board's order, and an In Progress task renders in In Progress", async () => {
    await db.raw`update tasks set column_id = ${COL.doing} where id = ${T.t2}`;
    const p = (await projection("adminB"))!;
    expect(p.columns.map((c) => c.id)).toEqual([COL.todo, COL.doing, COL.done]);
    expect(p.tasks.find((t) => t.id === T.t2)!.columnId).toBe(COL.doing);
    await db.raw`update tasks set column_id = ${COL.todo} where id = ${T.t2}`;
  });

  it("a board move by a delegate (any role) changes the one task row, seen by the owner", async () => {
    const move = async (label: string, toColumnId: string, boardId = board.boardId) => {
      as(label);
      const { POST } = await import("@/app/api/tasks/move/route");
      return ((await POST(req({ boardId, taskId: T.t2, toColumnId, newIndex: 0 }))) as Response).status;
    };
    expect(await move("viewerB", COL.doing)).toBe(200);
    expect(await move("staffB", COL.done)).toBe(200);
    as("adminA");
    const { GET } = await import("@/app/api/tasks/[taskId]/route");
    const a = await ((await GET(req(), { params: Promise.resolve({ taskId: T.t2 }) })) as Response).json();
    expect(a.task.columnId).toBe(COL.done);
    expect((await projection("adminB"))!.tasks.find((t) => t.id === T.t2)!.columnId).toBe(COL.done);
    // Invalid and cross-board targets stay refused, and change nothing.
    const [otherCol] = await db.raw`select id from columns where board_id = ${board2} limit 1`;
    expect(await move("adminB", otherCol.id)).toBe(400);
    expect(await move("adminB", crypto.randomUUID())).toBe(400);
    expect(await move("adminB", COL.todo, board2)).toBe(400);
    expect((await db.raw`select column_id from tasks where id = ${T.t2}`)[0].column_id).toBe(COL.done);
    expect(await move("adminB", COL.todo)).toBe(200);
  });

  it("creator-only board actions are refused for collaborators on the server", async () => {
    const before = await db.raw`select id, name, position from columns where board_id = ${board.boardId} order by position`;
    const taskCount = Number((await db.raw`select count(*)::int n from tasks where board_id = ${board.boardId}`)[0].n);
    for (const label of ["adminB", "viewerB"]) {
      as(label);
      const tasksRoute = await import("@/app/api/tasks/route");
      const create = (await tasksRoute.POST(req({ boardId: board.boardId, columnId: COL.todo, title: "Injected by delegate" }))) as Response;
      expect([400, 403, 404]).toContain(create.status);
      const cols = await import("@/app/api/boards/[boardId]/columns/route");
      expect([403, 404]).toContain(((await cols.POST(req({ name: "Delegate column" }), { params: Promise.resolve({ boardId: board.boardId }) })) as Response).status);
      const col = await import("@/app/api/boards/[boardId]/columns/[columnId]/route");
      expect([403, 404]).toContain(((await col.PATCH(req({ name: "Renamed" }), { params: Promise.resolve({ boardId: board.boardId, columnId: COL.todo }) })) as Response).status);
      expect([403, 404]).toContain(((await col.DELETE(req(), { params: Promise.resolve({ boardId: board.boardId, columnId: COL.done }) })) as Response).status);
      const boardRoute = await import("@/app/api/boards/[boardId]/route");
      expect([403, 404]).toContain(((await boardRoute.PATCH(req({ name: "Renamed board" }), { params: Promise.resolve({ boardId: board.boardId }) })) as Response).status);
      expect([403, 404]).toContain(((await boardRoute.DELETE(req(), { params: Promise.resolve({ boardId: board.boardId }) })) as Response).status);
      const task = await import("@/app/api/tasks/[taskId]/route");
      expect([403, 404]).toContain(((await task.DELETE(req(), { params: Promise.resolve({ taskId: T.t2 }) })) as Response).status);
    }
    expect(await db.raw`select id, name, position from columns where board_id = ${board.boardId} order by position`).toEqual(before);
    expect(Number((await db.raw`select count(*)::int n from tasks where board_id = ${board.boardId}`)[0].n)).toBe(taskCount);
    expect((await db.raw`select name from boards where id = ${board.boardId}`)[0].name).toBe(BOARD_NAME);
  });
});
