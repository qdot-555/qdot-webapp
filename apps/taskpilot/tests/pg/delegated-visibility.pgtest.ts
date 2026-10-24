import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { taskSearchProvider } from "@/lib/search/server/providers/tasks";
import { openTestDb, seedBoard, seedOrgs } from "./race-db";

// One delegated-task visibility rule at every entry point: a task is visible to an
// organization through a delegation edge only if that edge is active, has no
// revoked_at, and every ancestor edge on the same task is active with no revoked_at,
// up to a root edge. Hidden tasks must not leak through titles, snippets, counts or
// labels either.

const h = vi.hoisted(() => ({ ctx: null as null | { id: string; email: string; activeWorkspace: Record<string, unknown> } }));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getServerUser: async () => (h.ctx ? { id: h.ctx.id, email: h.ctx.email } : null),
  getUserContext: async () => h.ctx,
}));

const db = openTestDb();
const T: Record<string, string> = {};
const U: Record<string, string> = {};
const W: Record<string, string> = {};
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let boards: Record<string, string> = {};

async function addUser(label: string, orgId: string, role: string, workspaceId: string | null = null) {
  const id = crypto.randomUUID();
  await db.raw`insert into profiles (user_id, email) values (${id}, ${`${label}-${id.slice(0, 8)}@example.test`})`;
  await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgId}, ${id}, ${role}, 'active', ${workspaceId})`;
  U[label] = id;
  return id;
}
async function edge(taskId: string, by: string, to: string, status: string, parent: string | null = null, revokedAt: Date | null = null) {
  const [d] = await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status, revoked_at)
    values (${taskId}, ${parent}, ${by}, ${to}, ${orgs.A.adminUserId}, ${status}, ${revokedAt}) returning id`;
  return d.id as string;
}
const as = (label: string, orgKey: keyof typeof orgs, role: string) => {
  h.ctx = {
    id: U[label],
    email: `${label}@example.test`,
    activeWorkspace: { id: W[orgKey], type: "organization", name: `WS ${orgKey}`, slug: null, role, orgId: orgs[orgKey].orgId },
  };
};
// One executor for all resolver checks (a connection per call would exhaust the server).
let resolverExec: ReturnType<typeof db.connection> | null = null;
const resolverDb = () => (resolverExec ??= db.connection());
const ids = (...names: string[]) => names.map((n) => T[n]).sort();
const DELEGATED = ["valid", "revokedAt", "childUnderRevoked", "deep", "invalidAncestor", "cycle", "chain", "pending", "legacyLive", "legacyRevokedAt", "legacyRevokedAtToE"];

/** Finds the props of the first element of `type` in a server-rendered element tree. */
function findProps(node: unknown, type: unknown): Record<string, any> | null {
  if (Array.isArray(node)) { for (const n of node) { const r = findProps(n, type); if (r) return r; } return null; }
  if (!isValidElement(node)) return null;
  const el = node as ReactElement<Record<string, any>>;
  if (el.type === type) return el.props;
  return findProps(el.props?.children, type);
}

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C", "D", "E", "X"]);
  for (const k of Object.keys(orgs)) {
    U[`admin${k}`] = orgs[k].adminUserId;
  }
  const boardA = await seedBoard(db.raw, orgs.A.orgId);
  W.A = boardA.workspaceId; boards.A = boardA.boardId;
  for (const k of ["B", "C", "D", "E", "X"]) {
    const [w] = await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${`WS ${k}`}, ${orgs[k].orgId}) returning id`;
    W[k] = w.id;
    await db.raw`update memberships set workspace_id = ${w.id} where org_id = ${orgs[k].orgId}`;
  }
  await db.raw`update memberships set workspace_id = ${W.A} where org_id = ${orgs.A.orgId}`;
  await addUser("ownerA", orgs.A.orgId, "owner", W.A);
  await addUser("memberA", orgs.A.orgId, "member", W.A);
  await addUser("viewerA", orgs.A.orgId, "viewer", W.A);
  // Legacy collaborator: collaborator role in A, and an admin of D
  const collab = await addUser("collabA", orgs.A.orgId, "collaborator", W.A);
  await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs.D.orgId}, ${collab}, 'admin', 'active', ${W.D})`;
  // A second legacy collaborator in A, admin of E, whose only A-delegated edge carries revoked_at
  const collab2 = await addUser("collab2A", orgs.A.orgId, "collaborator", W.A);
  await db.raw`insert into memberships (org_id, user_id, role, status, workspace_id) values (${orgs.E.orgId}, ${collab2}, 'admin', 'active', ${W.E})`;

  for (const n of ["internal", ...DELEGATED]) {
    T[n] = await boardA.newTask(`vis ${n}`);
    await db.raw`update tasks set description = ${`vis-secret ${n}`} where id = ${T[n]}`;
  }
  await db.raw`insert into task_assignees (task_id, user_id) values (${T.internal}, ${U.memberA}), (${T.internal}, ${U.viewerA})`;

  const A = orgs.A.orgId, B = orgs.B.orgId, C = orgs.C.orgId, D = orgs.D.orgId, E = orgs.E.orgId;
  // valid: A→B active
  const validAB = await edge(T.valid, A, B, "active");
  // revoked_at set on an edge still marked active (inconsistent row)
  await edge(T.revokedAt, A, B, "active", null, new Date());
  // child under a revoked parent: A→B revoked, B→C active
  const rAB = await edge(T.childUnderRevoked, A, B, "revoked", null, new Date());
  await edge(T.childUnderRevoked, B, C, "active", rAB);
  // deeper descendant: A→B active, B→C revoked, C→D active, D→E active
  const dAB = await edge(T.deep, A, B, "active");
  const dBC = await edge(T.deep, B, C, "revoked", dAB, new Date());
  const dCD = await edge(T.deep, C, D, "active", dBC);
  await edge(T.deep, D, E, "active", dCD);
  // invalid ancestor: B→C on this task whose parent is an edge of another task
  await edge(T.invalidAncestor, B, C, "active", validAB);
  // cycle: two active edges that point at each other, no root
  const c1 = await edge(T.cycle, A, B, "active");
  const c2 = await edge(T.cycle, B, C, "active", c1);
  await db.raw`update task_delegations set parent_delegation_id = ${c2} where id = ${c1}`;
  // valid multi-level chain: A→B→C→D, all active
  const hAB = await edge(T.chain, A, B, "active");
  const hBC = await edge(T.chain, B, C, "active", hAB);
  await edge(T.chain, C, D, "active", hBC);
  // pending: A→B pending
  await edge(T.pending, A, B, "pending");
  // root edges straight from A to D (what the legacy collaborator branch lists): live, and with revoked_at set
  await edge(T.legacyLive, A, D, "active");
  await edge(T.legacyRevokedAt, A, D, "active", null, new Date());
  await edge(T.legacyRevokedAtToE, A, E, "active", null, new Date());
});
afterAll(() => db.end());

// Expected visibility for each delegate organization.
const EXPECT: Record<string, string[]> = {
  B: ["valid", "deep", "chain"],
  C: ["chain"],
  D: ["chain", "legacyLive"],
  E: [],
  X: [],
};

describe("opening a task (getTaskRelationshipContext)", () => {
  for (const [org, visible] of Object.entries(EXPECT)) {
    it(`org ${org}: can open exactly ${visible.join(", ") || "nothing"}`, async () => {
      const open: string[] = [];
      for (const n of DELEGATED) {
        const ctx = await getTaskRelationshipContext(resolverDb(), T[n], U[`admin${org}`]);
        if (ctx?.canViewTask) open.push(n);
      }
      expect(open.sort()).toEqual([...visible].sort());
    });
  }

  it("owner-org roles are unchanged: owner/admin all, member/viewer only the assigned task", async () => {
    for (const [who, expected] of [["ownerA", [...DELEGATED, "internal"]], ["adminA", [...DELEGATED, "internal"]], ["memberA", ["internal"]], ["viewerA", ["internal"]]] as const) {
      const open: string[] = [];
      for (const n of ["internal", ...DELEGATED]) {
        if ((await getTaskRelationshipContext(resolverDb(), T[n], U[who]))?.canViewTask) open.push(n);
      }
      expect(open.sort(), who).toEqual([...expected].sort());
    }
  });
});

describe("search (results, snippets and counts)", () => {
  for (const [org, visible] of Object.entries(EXPECT)) {
    it(`org ${org}: results are exactly ${visible.join(", ") || "none"}, and no hidden snippet`, async () => {
      const ctx = { workspaceId: W[org], workspaceType: "organization" as const, orgId: orgs[org].orgId, userId: U[`admin${org}`], role: "admin" as const };
      const rows = await taskSearchProvider.search(ctx, "vis", 50);
      expect(rows.map((r) => r.id).sort()).toEqual(ids(...visible));
      expect(rows.length).toBe(visible.length);
      const hidden = await taskSearchProvider.search(ctx, "vis-secret", 50);
      expect(hidden.map((r) => r.id).sort()).toEqual(ids(...visible));
    });
  }
});

describe("organization task list API", () => {
  for (const [org, visible] of Object.entries(EXPECT)) {
    it(`org ${org}: lists exactly ${visible.join(", ") || "nothing"} of A's tasks`, async () => {
      as(`admin${org}`, org as keyof typeof orgs, "admin");
      const { GET } = await import("@/app/api/organizations/[orgId]/tasks/route");
      const res = await GET({ nextUrl: new URL("http://x") } as never, { params: Promise.resolve({ orgId: orgs[org].orgId }) });
      const body = await (res as Response).json();
      expect((res as Response).status).toBe(200);
      const aTaskIds = new Set(Object.values(T));
      const listed = (body.tasks as Array<{ id: string; title: string }>).filter((t) => aTaskIds.has(t.id));
      expect(listed.map((t) => t.id).sort()).toEqual(ids(...visible));
      expect(listed.map((t) => t.title).sort()).toEqual(visible.map((n) => `vis ${n}`).sort());
    });
  }
});

describe('dashboard "Delegated to Us"', () => {
  for (const [org, visible] of Object.entries(EXPECT)) {
    it(`org ${org}: shows exactly ${visible.join(", ") || "nothing"}`, async () => {
      as(`admin${org}`, org as keyof typeof orgs, "admin");
      const { default: Dashboard } = await import("@/app/dashboard/page");
      const { DelegatedTasksSection } = await import("@/components/collaborators/DelegatedTasksSection");
      const tree = await Dashboard();
      const section = findProps(tree, DelegatedTasksSection);
      const shown = ((section?.tasks ?? []) as Array<{ id: string; title: string }>).filter((t) => Object.values(T).includes(t.id));
      expect(shown.map((t) => t.id).sort()).toEqual(ids(...visible));
      expect(shown.map((t) => t.title).sort()).toEqual(visible.map((n) => `vis ${n}`).sort());
    });
  }

  // For a legacy collaborator the dashboard does not render the list when it has
  // content: any delegated task redirects to /board. The predicate decides that redirect.
  const dashboardOutcome = async () => {
    const { default: Dashboard } = await import("@/app/dashboard/page");
    const { DelegatedTasksSection } = await import("@/components/collaborators/DelegatedTasksSection");
    try {
      const section = findProps(await Dashboard(), DelegatedTasksSection);
      return { redirect: null as string | null, shown: ((section?.tasks ?? []) as Array<{ id: string }>).map((t) => t.id) };
    } catch (e) {
      const digest = String((e as { digest?: string }).digest ?? "");
      if (!digest.startsWith("NEXT_REDIRECT")) throw e;
      return { redirect: digest.split(";")[2] ?? digest, shown: [] as string[] };
    }
  };

  it("legacy collaborator with a live A→D edge is sent to the board", async () => {
    as("collabA", "A", "collaborator");
    expect((await dashboardOutcome()).redirect).toBe("/board");
  });

  it("legacy collaborator whose only A-delegated edge has revoked_at is not redirected and sees nothing", async () => {
    as("collab2A", "A", "collaborator");
    const outcome = await dashboardOutcome();
    expect(outcome.redirect).toBeNull();
    expect(outcome.shown.filter((id) => Object.values(T).includes(id))).toEqual([]);
  });
});

describe("board list", () => {
  it("legacy collaborator in A (admin of D) sees only tasks live-delegated to D, nothing hidden", async () => {
    as("collabA", "A", "collaborator");
    const { default: BoardPage } = await import("@/app/board/[boardId]/page");
    const BoardClient = (await import("@/app/board/[boardId]/BoardClient")).default;
    const el = await BoardPage({ params: Promise.resolve({ boardId: boards.A }), searchParams: Promise.resolve({}) });
    const props = findProps(el, BoardClient);
    const listed = (props?.tasks ?? []) as Array<{ id: string; title: string }>;
    expect(listed.map((t) => t.id).sort()).toEqual(ids("chain", "legacyLive"));
  });

  it("owner board labels name a partner only for live delegations", async () => {
    as("ownerA", "A", "owner");
    const { default: BoardPage } = await import("@/app/board/[boardId]/page");
    const BoardClient = (await import("@/app/board/[boardId]/BoardClient")).default;
    const props = findProps(await BoardPage({ params: Promise.resolve({ boardId: boards.A }), searchParams: Promise.resolve({}) }), BoardClient);
    const byId = new Map(((props?.tasks ?? []) as Array<{ id: string; isDelegated: boolean }>).map((t) => [t.id, t.isDelegated]));
    const labelled = Object.entries(T).filter(([, id]) => byId.get(id)).map(([n]) => n).sort();
    expect(labelled).toEqual(["chain", "deep", "legacyLive", "valid"]);
  });
});
