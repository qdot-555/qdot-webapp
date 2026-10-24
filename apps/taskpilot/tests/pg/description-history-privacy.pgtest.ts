import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Activity history privacy — GET /api/tasks/:id/description-history on real PostgreSQL.
// Tree A→B→C and A→X. Each viewer keeps every description entry (the description is shared
// content, and its attachments are listed from here), but an editor's identity (id, name,
// avatar) is shown only to the editor's own organization; anyone else sees "another
// organization". A revoked collaborator gets not found.

const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string } }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let board: Awaited<ReturnType<typeof seedBoard>>;
const U: Record<string, string> = {};
let taskId = "";
let BC = "";

async function history(label: string) {
  h.user = { id: U[label], email: `${label}@example.test` };
  const { GET } = await import("@/app/api/tasks/[taskId]/description-history/route");
  const res = (await GET({ nextUrl: new URL("http://x"), url: "http://x", headers: new Headers() } as never, { params: Promise.resolve({ taskId }) })) as Response;
  const text = await res.text();
  return { status: res.status, text, body: res.status === 200 ? JSON.parse(text) : null };
}

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "C", "X"]);
  for (const [s, t] of [["A", "B"], ["B", "C"], ["A", "X"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  board = await seedBoard(db.raw, orgs.A.orgId);
  for (const k of ["A", "B", "C", "X"]) U[`admin${k}`] = orgs[k].adminUserId;
  for (const [label, org] of [["staffA", "A"], ["staffB", "B"], ["staffC", "C"]] as const) {
    const id = crypto.randomUUID();
    await db.raw`insert into profiles (user_id, email, display_name) values (${id}, ${`${label}-${id.slice(0, 6)}@example.test`}, ${`Person ${label}`})`;
    await db.raw`insert into memberships (org_id, user_id, role, status) values (${orgs[org].orgId}, ${id}, 'member', 'active')`;
    U[label] = id;
  }
  taskId = await board.newTask("History task");
  const AB = (await db.raw`insert into task_delegations (task_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${taskId}, ${orgs.A.orgId}, ${orgs.B.orgId}, ${U.adminA}, 'active') returning id`)[0].id;
  BC = (await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${taskId}, ${AB}, ${orgs.B.orgId}, ${orgs.C.orgId}, ${U.adminA}, 'active') returning id`)[0].id;
  await db.raw`insert into task_delegations (task_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${taskId}, ${orgs.A.orgId}, ${orgs.X.orgId}, ${U.adminA}, 'active')`;
  // Edits by each org's people (B and C edits are historical, from before the S4/stage-1 policy).
  for (const [i, editor] of ["staffA", "staffB", "staffC"].entries()) {
    await db.raw`insert into task_description_history (task_id, edited_by_user_id, previous_text, next_text, created_at)
      values (${taskId}, ${U[editor]}, ${`v${i}`}, ${`v${i + 1}`}, ${new Date(Date.now() - (3 - i) * 60_000)})`;
  }
});
afterAll(() => db.end());

const OWN: Record<string, string | null> = { adminA: "staffA", adminB: "staffB", adminC: "staffC", adminX: null };

describe("editor identity only for the editor's own organization", () => {
  for (const [label, own] of Object.entries(OWN)) {
    it(`${label}: every entry, named only for ${own ?? "nobody"}`, async () => {
      const r = await history(label);
      expect(r.status).toBe(200);
      expect(r.body.history).toHaveLength(3); // the shared description's full history
      const named = (r.body.history as Array<{ editedByUserId: string | null; editorDisplayName: string | null; editorIsExternal: boolean }>)
        .filter((e) => e.editedByUserId)
        .map((e) => e.editedByUserId);
      expect(named).toEqual(own ? [U[own]] : []);
      for (const e of r.body.history) {
        if (!e.editedByUserId) {
          expect(e.editorIsExternal).toBe(true);
          expect(e.editorDisplayName).toBeNull();
          expect(e.editorAvatarUrl).toBeNull();
        }
      }
      for (const other of ["staffA", "staffB", "staffC"].filter((k) => k !== own)) {
        expect(r.text).not.toContain(U[other]);
        expect(r.text).not.toContain(`Person ${other}`);
      }
    });
  }

  it("a revoked collaborator (C after B→C is revoked) gets not found", async () => {
    await db.raw`update task_delegations set status = 'revoked', revoked_at = now() where id = ${BC}`;
    expect((await history("adminC")).status).toBe(404);
    expect((await history("adminB")).status).toBe(200);
    await db.raw`update task_delegations set status = 'active', revoked_at = null where id = ${BC}`;
  });
});
