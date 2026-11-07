import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  acceptCollaboration,
  continueCollaboration,
  createCollaboration,
  declineCollaboration,
  setWaitingNote,
  startCollaboration,
  stopCollaboration,
  validateCollaborationColumns,
} from "@/lib/tasks/collaboration-service";
import { listCollaborations } from "@/lib/tasks/collaboration-queries";
import {
  collaborationBoardDeleteBlock,
  collaborationDeleteBlock,
  collaborationOrgDeleteBlock,
} from "@/lib/tasks/collaboration-delete-guards";
import type { LifecycleDb } from "@/lib/tasks/delegation-service";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { approveLink, openTestDb, seedBoard, seedOrgs } from "./race-db";

// Collaboration subtasks (migration 0077) on real PostgreSQL: each collaboration is a subtask of
// the task, on its own board, shared by exactly two organizations; nothing is ever deleted.

describe("collaboration subtasks on real PostgreSQL", () => {
  const db = openTestDb();
  const exec = () => db.connection() as unknown as LifecycleDb;
  let x: LifecycleDb;
  let orgs: Awaited<ReturnType<typeof seedOrgs>>;
  let ownerBoard: Awaited<ReturnType<typeof seedBoard>>;

  /** A task on the owner's board, with To Do / In progress / Done columns and one label. */
  async function ownerTask(title = "Road project") {
    const id = await ownerBoard.newTask(title);
    await db.raw`update tasks set description = 'Lay 2 km of road', priority = 'high' where id = ${id}`;
    const [label] = await db.raw`insert into labels (board_id, name, color) values (${ownerBoard.boardId}, ${"civil-" + id.slice(0, 6)}, 'red') returning id`;
    await db.raw`insert into task_labels (task_id, label_id) values (${id}, ${label.id})`;
    return id;
  }

  const events = async (delegationId: string) =>
    db.raw`select event, from_status, to_status, actor_user_id, actor_org_id, reason
           from task_delegation_events where delegation_id = ${delegationId} order by created_at, event`;

  beforeAll(async () => {
    x = exec();
    orgs = await seedOrgs(db.raw, ["Owner", "C1", "C2", "D1", "Stranger"]);
    for (const [a, b] of [["Owner", "C1"], ["Owner", "C2"], ["C1", "D1"], ["C1", "C2"]]) {
      await approveLink(db.raw, orgs[a].orgId, orgs[b].orgId);
    }
    // Every org needs a workspace; the owner's comes with its board.
    ownerBoard = await seedBoard(db.raw, orgs.Owner.orgId);
    for (const n of ["C1", "C2", "D1"]) {
      await db.raw`insert into workspaces (type, name, org_id) values ('organization', ${n + " WS"}, ${orgs[n].orgId})`;
    }
    await db.raw`update columns set column_kind = 'backlog', name = 'To Do', position = 0 where id = ${ownerBoard.columnId}`;
    await db.raw`insert into columns (board_id, name, column_kind, position) values
      (${ownerBoard.boardId}, 'In progress', 'active', 1), (${ownerBoard.boardId}, 'Done', 'done', 2)`;
  });
  afterAll(() => db.end());

  const create = (parentTaskId: string, by: string, to: string, extra: Record<string, unknown> = {}) =>
    createCollaboration(x, {
      parentTaskId,
      actorUserId: orgs[by].adminUserId,
      actingOrgId: orgs[by].orgId,
      targetOrgId: orgs[to].orgId,
      ...extra,
    });

  it("creates a pre-filled subtask on its own board, in To Do, with the parent's columns by default", async () => {
    const parent = await ownerTask();
    const r = await create(parent, "Owner", "C1");
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    const [sub] = await db.raw`select t.*, b.kind, b.task_add_mode, b.org_id board_org from tasks t join boards b on b.id = t.board_id where t.id = ${r.data.subtaskId}`;
    expect(sub).toMatchObject({
      title: "Road project",
      description: "Lay 2 km of road",
      priority: "high",
      parent_task_id: parent,
      root_task_id: parent,
      org_id: orgs.Owner.orgId,
      workspace_id: ownerBoard.workspaceId,
      kind: "collaboration",
      task_add_mode: "none",
    });
    expect(sub.board_id).not.toBe(ownerBoard.boardId);

    const cols = await db.raw`select name, column_kind from columns where board_id = ${r.data.boardId} order by position`;
    expect(cols.map((c) => c.name)).toEqual(["To Do", "In progress", "Done"]);
    const [col] = await db.raw`select column_kind from columns where id = ${sub.column_id}`;
    expect(col.column_kind).toBe("backlog");

    const subLabels = await db.raw`select l.name, l.board_id from task_labels tl join labels l on l.id = tl.label_id where tl.task_id = ${r.data.subtaskId}`;
    expect(subLabels).toHaveLength(1);
    expect(subLabels[0].board_id).toBe(r.data.boardId);

    // The customer is not copied, nor the parent organization's private work.
    const [{ n }] = await db.raw`select count(*)::int n from task_customers where task_id = ${r.data.subtaskId}`;
    expect(n).toBe(0);

    expect(r.data.delegation).toMatchObject({ status: "pending", taskId: r.data.subtaskId, parentDelegationId: null });
    const [edge] = await db.raw`select from_org_name, to_org_name from task_delegations where id = ${r.data.delegation.id}`;
    expect(edge).toEqual({ from_org_name: "Org Owner", to_org_name: "Org C1" });
  });

  it("the first collaboration with a partner sets their board's columns; later ones join that board", async () => {
    // A partner Owner has not collaborated with yet: no partnership board so far.
    const fresh = await seedOrgs(db.raw, ["Fresh"]);
    orgs.Fresh = fresh.Fresh;
    await approveLink(db.raw, orgs.Owner.orgId, orgs.Fresh.orgId);
    const parent = await ownerTask();
    const r = await create(parent, "Owner", "Fresh", {
      columns: [
        { name: "To Do", columnKind: "backlog" },
        { name: "Quotation", columnKind: "active" },
        { name: "Billing", columnKind: "active" },
        { name: "Done", columnKind: "done" },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const cols = await db.raw`select name from columns where board_id = ${r.data.boardId} order by position`;
    expect(cols.map((c) => c.name)).toEqual(["To Do", "Quotation", "Billing", "Done"]);

    // The next one with the same partner joins the same board, with its columns, in To Do.
    const second = await create(await ownerTask(), "Owner", "Fresh", { columns: [{ name: "To Do", columnKind: "backlog" }, { name: "Other", columnKind: "active" }] });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.data.boardId).toBe(r.data.boardId);
    const [placed] = await db.raw`select c.name from tasks t join columns c on c.id = t.column_id where t.id = ${second.data.subtaskId}`;
    expect(placed.name).toBe("To Do");
    expect((await db.raw`select name from columns where board_id = ${r.data.boardId} order by position`).map((c) => c.name)).toEqual(["To Do", "Quotation", "Billing", "Done"]);
    // One board per direction.
    const [{ boards: n }] = await db.raw`select count(*)::int as boards from boards where kind = 'collaboration' and org_id = ${orgs.Owner.orgId} and collaboration_partner_org_id = ${orgs.Fresh.orgId}`;
    expect(n).toBe(1);

    const bad = await create(await ownerTask(), "Owner", "C1", { columns: [{ name: "Working", columnKind: "active" }] });
    expect(bad).toMatchObject({ ok: false, code: "INVALID_COLUMNS" });
    expect(validateCollaborationColumns([{ name: "A", columnKind: "backlog" }, { name: "a", columnKind: "done" }]).ok).toBe(false);
  });

  it("the partner sees the subtask only once it is accepted, and the parent stays the owner's alone", async () => {
    const parent = await ownerTask();
    const r = await create(parent, "Owner", "C1");
    if (!r.ok) throw new Error(r.error);

    const before = await getTaskRelationshipContext(x, r.data.subtaskId, orgs.C1.adminUserId);
    expect(before?.canViewTask).toBe(false);

    const acc = await acceptCollaboration(x, { delegationId: r.data.delegation.id, actorUserId: orgs.C1.adminUserId });
    expect(acc.ok).toBe(true);
    const after = await getTaskRelationshipContext(x, r.data.subtaskId, orgs.C1.adminUserId);
    expect(after).toMatchObject({ canViewTask: true, relationship: "DIRECT_DELEGATE" });

    const original = await getTaskRelationshipContext(x, parent, orgs.C1.adminUserId);
    expect(original?.canViewTask).toBe(false);
  });

  it("on hold: invisible to the partner, with a waiting note, until the owner starts it", async () => {
    const parent = await ownerTask();
    const r = await create(parent, "Owner", "C2", { onHold: true, waitingNote: "Waiting on materials" });
    if (!r.ok) throw new Error(r.error);
    expect(r.data.delegation.status).toBe("on_hold");

    const ctx = await getTaskRelationshipContext(x, r.data.subtaskId, orgs.C2.adminUserId);
    expect(ctx?.canViewTask).toBe(false);
    expect(ctx?.relationship).toBe("UNRELATED_ORGANIZATION");
    // The partner cannot accept what it has not been shown.
    const early = await acceptCollaboration(x, { delegationId: r.data.delegation.id, actorUserId: orgs.C2.adminUserId });
    expect(early.ok).toBe(false);

    const note = await setWaitingNote(x, { delegationId: r.data.delegation.id, actorUserId: orgs.Owner.adminUserId, note: "Expected 15 Nov" });
    expect(note.ok && note.data.waitingNote).toBe("Expected 15 Nov");
    expect((await setWaitingNote(x, { delegationId: r.data.delegation.id, actorUserId: orgs.C2.adminUserId, note: "x" })).ok).toBe(false);

    const started = await startCollaboration(x, { delegationId: r.data.delegation.id, actorUserId: orgs.Owner.adminUserId });
    expect(started.ok && started.data.status).toBe("pending");
    expect((await acceptCollaboration(x, { delegationId: r.data.delegation.id, actorUserId: orgs.C2.adminUserId })).ok).toBe(true);

    // The note stays for the partner to see until the owner clears it: then it can go ahead.
    const [kept] = await db.raw`select waiting_note from task_delegations where id = ${r.data.delegation.id}`;
    expect(kept.waiting_note).toBe("Expected 15 Nov");
    const cleared = await setWaitingNote(x, { delegationId: r.data.delegation.id, actorUserId: orgs.Owner.adminUserId, note: null });
    expect(cleared.ok && cleared.data.waitingNote).toBeNull();
    const log = await events(r.data.delegation.id);
    expect(log.filter((e) => e.event === "waiting_note_changed")).toHaveLength(2);
  });

  it("collaborates further at any depth; each pair sees only its own collaborations", async () => {
    const parent = await ownerTask();
    const s1 = await create(parent, "Owner", "C1");
    if (!s1.ok) throw new Error(s1.error);

    // C1 cannot collaborate further before accepting.
    expect(await create(s1.data.subtaskId, "C1", "D1")).toMatchObject({ ok: false, code: "NOT_AUTHORIZED" });
    await acceptCollaboration(x, { delegationId: s1.data.delegation.id, actorUserId: orgs.C1.adminUserId });

    const s2 = await create(s1.data.subtaskId, "C1", "D1");
    if (!s2.ok) throw new Error(s2.error);
    const [sub2] = await db.raw`select org_id, parent_task_id, root_task_id, workspace_id from tasks where id = ${s2.data.subtaskId}`;
    expect(sub2).toMatchObject({ org_id: orgs.C1.orgId, parent_task_id: s1.data.subtaskId, root_task_id: parent });
    expect(sub2.workspace_id).not.toBe(ownerBoard.workspaceId);

    // The owner's side of S1 does not collaborate from it; it collaborates from the original.
    expect(await create(s1.data.subtaskId, "Owner", "C2")).toMatchObject({ ok: false, code: "NOT_AUTHORIZED" });

    // Lists: the owner sees its own collaboration from the original; C1 sees its own from S1.
    expect((await listCollaborations(x, { taskId: parent, viewerOrgId: orgs.Owner.orgId })).map((c) => c.partnerOrgName)).toEqual(["Org C1"]);
    expect((await listCollaborations(x, { taskId: s1.data.subtaskId, viewerOrgId: orgs.C1.orgId })).map((c) => c.partnerOrgName)).toEqual(["Org D1"]);
    expect(await listCollaborations(x, { taskId: s1.data.subtaskId, viewerOrgId: orgs.Owner.orgId })).toEqual([]);

    // The owner never reaches the C1 ↔ D1 subtask.
    await acceptCollaboration(x, { delegationId: s2.data.delegation.id, actorUserId: orgs.D1.adminUserId });
    expect((await getTaskRelationshipContext(x, s2.data.subtaskId, orgs.Owner.adminUserId))?.canViewTask).toBe(false);
    expect((await getTaskRelationshipContext(x, s2.data.subtaskId, orgs.D1.adminUserId))?.canViewTask).toBe(true);
  });

  it("refuses partners outside the circle, already up the chain, or already collaborating on the task", async () => {
    const parent = await ownerTask();
    expect(await create(parent, "Owner", "Stranger")).toMatchObject({ ok: false, code: "TARGET_ORGANIZATION_NOT_ALLOWED" });

    const s1 = await create(parent, "Owner", "C1");
    if (!s1.ok) throw new Error(s1.error);
    expect(await create(parent, "Owner", "C1")).toMatchObject({ ok: false, code: "DUPLICATE_COLLABORATION" });

    await acceptCollaboration(x, { delegationId: s1.data.delegation.id, actorUserId: orgs.C1.adminUserId });
    // Owner is above C1 on this chain.
    await approveLink(db.raw, orgs.C1.orgId, orgs.Owner.orgId).catch(() => undefined);
    expect(await create(s1.data.subtaskId, "C1", "Owner")).toMatchObject({ ok: false, code: "ALREADY_IN_CHAIN" });
  });

  it("only one of two simultaneous collaborations with the same partner is created", async () => {
    const parent = await ownerTask();
    const a = db.scopedConnection();
    const b = db.scopedConnection();
    try {
      const results = await Promise.all(
        [a, b].map((c) =>
          createCollaboration(c.db as unknown as LifecycleDb, {
            parentTaskId: parent,
            actorUserId: orgs.Owner.adminUserId,
            actingOrgId: orgs.Owner.orgId,
            targetOrgId: orgs.C2.orgId,
          })
        )
      );
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.find((r) => !r.ok)).toMatchObject({ code: "DUPLICATE_COLLABORATION" });
      const [{ n }] = await db.raw`select count(*)::int n from tasks where parent_task_id = ${parent}`;
      expect(n).toBe(1);
    } finally {
      await Promise.all([a.end(), b.end()]);
    }
  });

  it("stop and decline need a reason, keep everything, and record who and why", async () => {
    const parent = await ownerTask();
    const r = await create(parent, "Owner", "C1");
    if (!r.ok) throw new Error(r.error);
    const id = r.data.delegation.id;

    expect(await declineCollaboration(x, { delegationId: id, actorUserId: orgs.C1.adminUserId, reason: "  " })).toMatchObject({ code: "REASON_REQUIRED" });
    await acceptCollaboration(x, { delegationId: id, actorUserId: orgs.C1.adminUserId });

    // The partner can stop too.
    const stopped = await stopCollaboration(x, { delegationId: id, actorUserId: orgs.C1.adminUserId, reason: "Materials unavailable" });
    expect(stopped.ok).toBe(true);
    const [edge] = await db.raw`select status, ended_reason, ended_by_org_id, ended_at from task_delegations where id = ${id}`;
    expect(edge).toMatchObject({ status: "revoked", ended_reason: "Materials unavailable", ended_by_org_id: orgs.C1.orgId });
    expect(edge.ended_at).not.toBeNull();
    // The partner had accepted it: it keeps it as a read-only record (Stage 3), never editable.
    expect(await getTaskRelationshipContext(x, r.data.subtaskId, orgs.C1.adminUserId)).toMatchObject({
      canViewTask: true,
      canModifyTask: false,
      canComment: false,
      endedCollaborationRecord: true,
    });

    // The subtask is still there, as a record.
    const [{ n }] = await db.raw`select count(*)::int n from tasks where id = ${r.data.subtaskId}`;
    expect(n).toBe(1);

    const log = await events(id);
    expect(log.map((e) => [e.event, e.from_status, e.to_status])).toEqual([
      ["created", null, "pending"],
      ["status_changed", "pending", "active"],
      ["status_changed", "active", "revoked"],
    ]);
    expect(log[1]).toMatchObject({ actor_user_id: orgs.C1.adminUserId, actor_org_id: orgs.C1.orgId });
    expect(log[2]).toMatchObject({ actor_org_id: orgs.C1.orgId, reason: "Materials unavailable" });

    // Declining records its reason too.
    const d = await create(parent, "Owner", "C2");
    if (!d.ok) throw new Error(d.error);
    const declined = await declineCollaboration(x, { delegationId: d.data.delegation.id, actorUserId: orgs.C2.adminUserId, reason: "Fully booked" });
    expect(declined.ok).toBe(true);
    const dlog = await events(d.data.delegation.id);
    expect(dlog.at(-1)).toMatchObject({ to_status: "declined", reason: "Fully booked", actor_org_id: orgs.C2.orgId });
  });

  it("the event history is append-only", async () => {
    const parent = await ownerTask();
    const r = await create(parent, "Owner", "C1");
    if (!r.ok) throw new Error(r.error);
    await expect(db.raw`update task_delegation_events set reason = 'x' where delegation_id = ${r.data.delegation.id}`).rejects.toThrow(/append-only/);
    await expect(db.raw`delete from task_delegation_events where delegation_id = ${r.data.delegation.id}`).rejects.toThrow(/append-only/);
  });

  it("continue as a new collaboration: pre-filled from the stopped one, linked to it", async () => {
    const parent = await ownerTask();
    const first = await create(parent, "Owner", "C1");
    if (!first.ok) throw new Error(first.error);
    await db.raw`update tasks set title = 'Road project, phase 2' where id = ${first.data.subtaskId}`;
    expect(await continueCollaboration(x, {
      stoppedDelegationId: first.data.delegation.id, actorUserId: orgs.Owner.adminUserId, actingOrgId: orgs.Owner.orgId, targetOrgId: orgs.C2.orgId,
    })).toMatchObject({ ok: false, code: "INVALID_STATE" });

    await stopCollaboration(x, { delegationId: first.data.delegation.id, actorUserId: orgs.Owner.adminUserId, reason: "Partner left" });
    const next = await continueCollaboration(x, {
      stoppedDelegationId: first.data.delegation.id, actorUserId: orgs.Owner.adminUserId, actingOrgId: orgs.Owner.orgId, targetOrgId: orgs.C2.orgId,
    });
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    const [sub] = await db.raw`select title, parent_task_id from tasks where id = ${next.data.subtaskId}`;
    expect(sub).toEqual({ title: "Road project, phase 2", parent_task_id: parent });
    const [edge] = await db.raw`select continues_from_id from task_delegations where id = ${next.data.delegation.id}`;
    expect(edge.continues_from_id).toBe(first.data.delegation.id);
  });

  it("withdrawing an on-hold collaboration is the delegating side's, with a reason", async () => {
    const parent = await ownerTask();
    const r = await create(parent, "Owner", "C2", { onHold: true });
    if (!r.ok) throw new Error(r.error);
    expect((await stopCollaboration(x, { delegationId: r.data.delegation.id, actorUserId: orgs.C2.adminUserId, reason: "no" })).ok).toBe(false);
    const w = await stopCollaboration(x, { delegationId: r.data.delegation.id, actorUserId: orgs.Owner.adminUserId, reason: "Not needed after all" });
    expect(w.ok && w.data.status).toBe("revoked");
  });

  it("collaboration subtasks, their parents, boards and organizations are not deletable", async () => {
    const parent = await ownerTask();
    const r = await create(parent, "Owner", "C1");
    if (!r.ok) throw new Error(r.error);

    expect(await collaborationDeleteBlock(x, r.data.subtaskId)).toMatch(/kept as a record/);
    expect(await collaborationDeleteBlock(x, parent)).toMatch(/kept as a record/);
    expect(await collaborationDeleteBlock(x, await ownerTask("Unrelated"))).toBeNull();
    expect(await collaborationBoardDeleteBlock(x, r.data.boardId)).toMatch(/kept as a record/);
    expect(await collaborationBoardDeleteBlock(x, ownerBoard.boardId)).toMatch(/kept as a record/);
    expect(await collaborationOrgDeleteBlock(x, orgs.C1.orgId)).toMatch(/kept as a record/);
    expect(await collaborationOrgDeleteBlock(x, orgs.Stranger.orgId)).toBeNull();

    // The database refuses too: a parent cannot be deleted from under its collaborations.
    await expect(db.raw`delete from tasks where id = ${parent}`).rejects.toThrow(/foreign key/);
  });
});
