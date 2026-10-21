import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// The collaborator's "customer" card for its delegating organization, on real PostgreSQL.
// Chain A → B → X. Each delegate sees only its immediate parent's business details (name,
// company/trade name, email, phone, GSTIN) — never the root's, never PAN or addresses.

const db = openTestDb();
let orgs: Awaited<ReturnType<typeof seedOrgs>>;
let taskId = "";

beforeAll(async () => {
  orgs = await seedOrgs(db.raw, ["A", "B", "X"]);
  for (const [s, t] of [["A", "B"], ["B", "X"]]) await approveLink(db.raw, orgs[s].orgId, orgs[t].orgId);
  const board = await seedBoard(db.raw, orgs.A.orgId);
  taskId = await board.newTask("Card task");
  const [ab] = await db.raw`insert into task_delegations (task_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${taskId}, ${orgs.A.orgId}, ${orgs.B.orgId}, ${orgs.A.adminUserId}, 'active') returning id`;
  await db.raw`insert into task_delegations (task_id, parent_delegation_id, delegated_by_org_id, delegated_to_org_id, delegated_by_user_id, status)
    values (${taskId}, ${ab.id}, ${orgs.B.orgId}, ${orgs.X.orgId}, ${orgs.B.adminUserId}, 'active')`;
  // A: full profile with GSTIN on the profile. B: no GSTIN on the profile, one on its primary registration.
  await db.raw`insert into company_profiles (org_id, company_name, trade_name, gst_number, pan_number, address, company_email, company_phone)
    values (${orgs.A.orgId}, 'Apple Industries Pvt Ltd', 'Apple', '29ABCDE1234F1Z5', 'ABCDE1234F', '1 Root Street', 'accounts@apple.example', '+91 90000 00001')`;
  const [pb] = await db.raw`insert into company_profiles (org_id, company_name, pan_number, address, company_email, company_phone)
    values (${orgs.B.orgId}, 'Org B', 'PQRSX9876K', '2 Middle Road', 'ops@b.example', '+91 90000 00002') returning id`;
  await db.raw`insert into company_gst_registrations (org_id, company_profile_id, state, gstin, is_primary, registration_status)
    values (${orgs.B.orgId}, ${pb.id}, 'Karnataka', '29PQRSX9876K1Z2', 'true', 'Active')`;
});
afterAll(() => db.end());

const card = async (org: string) => {
  const { loadUpstreamCustomer } = await import("@/lib/tasks/collaboration-display");
  const { getTaskRelationshipContext } = await import("@/lib/tasks/task-access");
  const { db: appDb } = await import("@/data/store");
  return loadUpstreamCustomer(appDb, await getTaskRelationshipContext(appDb, taskId, orgs[org].adminUserId));
};

describe("delegating organization as the collaborator's customer", () => {
  it("B (direct) sees A's business details like a customer card", async () => {
    expect(await card("B")).toEqual({
      name: "Org A",
      companyName: "Apple Industries Pvt Ltd",
      email: "accounts@apple.example",
      phoneNumber: "+91 90000 00001",
      gstin: "29ABCDE1234F1Z5",
    });
  });

  it("X (deeper) sees B — its immediate parent — with B's GSTIN from its primary registration; nothing of A", async () => {
    const x = await card("X");
    expect(x).toEqual({ name: "Org B", companyName: null, email: "ops@b.example", phoneNumber: "+91 90000 00002", gstin: "29PQRSX9876K1Z2" });
    const text = JSON.stringify(x);
    for (const secret of ["Org A", "Apple", "accounts@apple.example", "29ABCDE1234F1Z5"]) expect(text).not.toContain(secret);
  });

  it("never carries PAN or addresses", async () => {
    const text = JSON.stringify([await card("B"), await card("X")]);
    for (const secret of ["ABCDE1234F\"", "PQRSX9876K\"", "Root Street", "Middle Road"]) expect(text).not.toContain(secret);
  });

  it("the owner gets no upstream card", async () => {
    expect(await card("A")).toBeNull();
  });
});
