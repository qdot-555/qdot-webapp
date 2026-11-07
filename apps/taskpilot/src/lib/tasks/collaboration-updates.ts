import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import {
  collaborationUpdates,
  memberships,
  organizations,
  taskDelegationEvents,
  taskConversationAttachment,
  taskDelegations,
  taskDescriptionAttachment,
  taskDescriptionHistory,
  tasks,
} from "@/db/schema";
import type { DbExecutor } from "@/lib/clone/db-executor";
import { insertDescriptionHistoryWithAttachments } from "@/lib/description-history";
import { createNotifications } from "@/lib/notifications/create";
import { DELEGATION_MANAGER_ROLES, isUserAuthorizedInOrg, type LifecycleDb } from "@/lib/tasks/delegation-service";
import { fail, loadOpenEdge, type CollaborationResult } from "@/lib/tasks/collaboration-service";
import { listCollaborations } from "@/lib/tasks/collaboration-queries";
import { SHARED_FIELDS, describeFields, type SharedField } from "@/lib/tasks/collaboration-update-fields";

export { SHARED_FIELDS, describeFields };

// Passing updates down a collaboration chain (migration 0079). The upper side of a collaboration
// owns its shared fields. When they change on a task with collaborations, the organization that
// decides sees the change highlighted and chooses which direct collaborators get it; each
// receiver decides again for its own. Nobody ever sees past their direct neighbour.

const OPEN = ["on_hold", "pending", "active"] as const;

async function orgName(db: DbExecutor, orgId: string) {
  const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, orgId)).limit(1);
  return org?.name ?? null;
}

/** Collaborations `orgId` started from `taskId` that are still running. */
async function runningCollaborations(db: DbExecutor, taskId: string, orgId: string) {
  return db
    .select({ delegationId: taskDelegations.id, subtaskId: tasks.id, partnerOrgId: taskDelegations.delegatedToOrgId })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .where(
      and(
        eq(tasks.parentTaskId, taskId),
        isNull(taskDelegations.parentDelegationId),
        eq(taskDelegations.delegatedByOrgId, orgId),
        inArray(taskDelegations.status, [...OPEN])
      )
    );
}

/** Opens (or widens) the update waiting for `orgId` on `taskId`. */
async function openUpdate(db: DbExecutor, args: { taskId: string; orgId: string; fromOrgId: string | null; fields: string[] }) {
  const [open] = await db
    .select({ id: collaborationUpdates.id, fields: collaborationUpdates.fields })
    .from(collaborationUpdates)
    .where(and(eq(collaborationUpdates.taskId, args.taskId), eq(collaborationUpdates.orgId, args.orgId), isNull(collaborationUpdates.resolvedAt)))
    .limit(1);
  const fromOrgName = args.fromOrgId ? await orgName(db, args.fromOrgId) : null;
  if (open) {
    await db
      .update(collaborationUpdates)
      .set({
        fields: [...new Set([...open.fields, ...args.fields])],
        fromOrgId: args.fromOrgId,
        fromOrgName,
        updatedAt: new Date(),
      })
      .where(eq(collaborationUpdates.id, open.id));
    return;
  }
  await db.insert(collaborationUpdates).values({ taskId: args.taskId, orgId: args.orgId, fromOrgId: args.fromOrgId, fromOrgName, fields: args.fields });
}

/**
 * Shared fields of `taskId` changed (an edit, or an update applied to it). For an organization's
 * own task with running collaborations: its update to pass on. For a collaboration task changed
 * by its upper side: the partner's update, highlighted until it passes it on or dismisses it.
 * Never throws: the change itself has already happened.
 */
export async function recordSharedFieldChange(
  db: DbExecutor,
  args: { taskId: string; actorUserId: string; fields: string[] }
): Promise<void> {
  const fields = args.fields.filter((f): f is SharedField => (SHARED_FIELDS as readonly string[]).includes(f));
  if (fields.length === 0) return;
  try {
    const [task] = await db.select({ orgId: tasks.orgId, parentTaskId: tasks.parentTaskId }).from(tasks).where(eq(tasks.id, args.taskId)).limit(1);
    if (!task) return;
    if (!task.parentTaskId) {
      if (!task.orgId || !(await isUserAuthorizedInOrg(db, args.actorUserId, task.orgId))) return;
      if ((await runningCollaborations(db, args.taskId, task.orgId)).length === 0) return;
      await openUpdate(db, { taskId: args.taskId, orgId: task.orgId, fromOrgId: null, fields });
      return;
    }
    const edge = await loadOpenEdge(db, args.taskId);
    if (!edge || !(await isUserAuthorizedInOrg(db, args.actorUserId, edge.delegatedByOrgId))) return;
    await openUpdate(db, { taskId: args.taskId, orgId: edge.delegatedToOrgId, fromOrgId: edge.delegatedByOrgId, fields });
  } catch (err) {
    console.warn("[collaborations] update record warning:", err);
  }
}

export type PendingCollaborationUpdate = {
  id: string;
  fields: string[];
  /** The direct neighbour it came from; null when it is the organization's own edit. */
  fromOrgName: string | null;
  /** Owner or admin: may pass it on or dismiss it. */
  canDecide: boolean;
  /** Its direct collaborators it can go to (none: just acknowledge it). */
  targets: Array<{ delegationId: string; partnerName: string }>;
};

/** The update waiting on `taskId` for the caller's organization, if any. */
export async function getPendingUpdate(
  db: DbExecutor,
  params: { taskId: string; userId: string; activeOrgId: string | null }
): Promise<PendingCollaborationUpdate | null> {
  if (!params.activeOrgId) return null;
  const [member] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.orgId, params.activeOrgId), eq(memberships.userId, params.userId), eq(memberships.status, "active")))
    .limit(1);
  if (!member) return null;
  const [open] = await db
    .select()
    .from(collaborationUpdates)
    .where(and(eq(collaborationUpdates.taskId, params.taskId), eq(collaborationUpdates.orgId, params.activeOrgId), isNull(collaborationUpdates.resolvedAt)))
    .limit(1);
  if (!open) return null;
  const running = (await listCollaborations(db, { taskId: params.taskId, viewerOrgId: params.activeOrgId })).filter((c) =>
    (OPEN as readonly string[]).includes(c.status)
  );
  return {
    id: open.id,
    fields: open.fields,
    fromOrgName: open.fromOrgName,
    canDecide: DELEGATION_MANAGER_ROLES.includes(member.role),
    targets: running.map((c) => ({ delegationId: c.delegationId, partnerName: c.partnerOrgName ?? "Invited organization" })),
  };
}

async function resolve(db: DbExecutor, id: string, userId: string, resolution: "shared" | "dismissed") {
  await db
    .update(collaborationUpdates)
    .set({ resolvedAt: new Date(), resolution, resolvedByUserId: userId, updatedAt: new Date() })
    .where(eq(collaborationUpdates.id, id));
}

/** Clears the waiting update without passing it on (also "Got it" when there is nobody to pass it to). */
export async function dismissUpdate(
  db: DbExecutor,
  params: { taskId: string; userId: string; activeOrgId: string | null }
): Promise<CollaborationResult<null>> {
  const pending = await getPendingUpdate(db, params);
  if (!pending) return fail("NOT_A_COLLABORATION", "There is no update to dismiss");
  if (!pending.canDecide) return fail("NOT_AUTHORIZED", "Only an owner or admin can decide about this update");
  await resolve(db, pending.id, params.userId, "dismissed");
  return { ok: true, data: null };
}

/**
 * Passes the waiting update on to the chosen direct collaborations: their copies take this
 * task's current values of the changed fields (and any description files they lack), they see
 * them highlighted, and their owners and admins are told.
 */
export async function shareUpdate(
  db: LifecycleDb,
  params: { taskId: string; userId: string; activeOrgId: string | null; delegationIds: string[] }
): Promise<CollaborationResult<{ sharedWith: number }>> {
  const pending = await getPendingUpdate(db, params);
  if (!pending) return fail("NOT_A_COLLABORATION", "There is no update to share");
  if (!pending.canDecide) return fail("NOT_AUTHORIZED", "Only an owner or admin can share this update");
  const allowed = new Set(pending.targets.map((t) => t.delegationId));
  const chosen = [...new Set(params.delegationIds)];
  if (chosen.length === 0) return fail("INVALID_STATE", "Choose at least one collaborator");
  if (chosen.some((id) => !allowed.has(id))) return fail("NOT_AUTHORIZED", "You can only share with your own collaborators on this task");

  const orgId = params.activeOrgId!;
  const [source] = await db
    .select({ title: tasks.title, description: tasks.description, dueDate: tasks.dueDate, priority: tasks.priority })
    .from(tasks)
    .where(eq(tasks.id, params.taskId))
    .limit(1);
  if (!source) return fail("NOT_A_COLLABORATION", "Task not found");
  const fields = pending.fields;
  const sourceFiles = fields.includes("files")
    ? await db
        .select({
          storagePath: taskDescriptionAttachment.storagePath,
          storageProvider: taskDescriptionAttachment.storageProvider,
          storageConnectionId: taskDescriptionAttachment.storageConnectionId,
          externalFileId: taskDescriptionAttachment.externalFileId,
          externalUrl: taskDescriptionAttachment.externalUrl,
          checksum: taskDescriptionAttachment.checksum,
          fileName: taskDescriptionAttachment.fileName,
          contentType: taskDescriptionAttachment.contentType,
          sizeBytes: taskDescriptionAttachment.sizeBytes,
        })
        .from(taskDescriptionAttachment)
        .innerJoin(taskDescriptionHistory, eq(taskDescriptionHistory.id, taskDescriptionAttachment.descriptionHistoryId))
        .where(eq(taskDescriptionHistory.taskId, params.taskId))
    : [];
  const fromName = await orgName(db, orgId);

  const edges = await db
    .select({ id: taskDelegations.id, taskId: taskDelegations.taskId, partnerOrgId: taskDelegations.delegatedToOrgId, status: taskDelegations.status })
    .from(taskDelegations)
    .where(inArray(taskDelegations.id, chosen));

  // Every copy takes the update together, or none does; notifications follow once it is done.
  const notices: Array<{ partnerOrgId: string; taskId: string; delegationId: string; title: string }> = [];
  await db.transaction(async (tx) => {
  for (const edge of edges) {
    const [target] = await tx.select({ description: tasks.description, title: tasks.title }).from(tasks).where(eq(tasks.id, edge.taskId)).limit(1);
    if (!target) continue;
    const set: Partial<typeof tasks.$inferInsert> = { updatedAt: new Date() };
    if (fields.includes("title")) set.title = source.title;
    if (fields.includes("description")) set.description = source.description;
    if (fields.includes("dueDate")) set.dueDate = source.dueDate;
    if (fields.includes("priority")) set.priority = source.priority;
    await tx.update(tasks).set(set).where(eq(tasks.id, edge.taskId));

    // The description's history (and its files, sharing the stored objects) on the copy.
    const have = fields.includes("files")
      ? new Set(
          (
            await tx
              .select({ storagePath: taskDescriptionAttachment.storagePath })
              .from(taskDescriptionAttachment)
              .innerJoin(taskDescriptionHistory, eq(taskDescriptionHistory.id, taskDescriptionAttachment.descriptionHistoryId))
              .where(eq(taskDescriptionHistory.taskId, edge.taskId))
          ).map((r) => r.storagePath)
        )
      : new Set<string>();
    const newFiles = sourceFiles.filter((f) => !have.has(f.storagePath));
    if (fields.includes("description") || newFiles.length > 0) {
      await insertDescriptionHistoryWithAttachments(tx as unknown as Parameters<typeof insertDescriptionHistoryWithAttachments>[0], {
        taskId: edge.taskId,
        editedByUserId: params.userId,
        previousText: target.description ?? null,
        nextText: fields.includes("description") ? source.description ?? null : target.description ?? null,
        attachments: newFiles,
      });
    }

    await tx.insert(taskDelegationEvents).values({
      delegationId: edge.id,
      taskId: edge.taskId,
      event: "update_received",
      actorUserId: params.userId,
      actorOrgId: orgId,
      details: { fields },
    });
    // The partner sees it highlighted, and decides in turn.
    await openUpdate(tx, { taskId: edge.taskId, orgId: edge.partnerOrgId, fromOrgId: orgId, fields });
    if (edge.status !== "on_hold") {
      notices.push({ partnerOrgId: edge.partnerOrgId, taskId: edge.taskId, delegationId: edge.id, title: fields.includes("title") ? source.title : target.title });
    }
  }
  await resolve(tx, pending.id, params.userId, "shared");
  });

  for (const notice of notices) {
    {
      try {
        const recipients = await db
          .select({ userId: memberships.userId })
          .from(memberships)
          .where(
            and(
              eq(memberships.orgId, notice.partnerOrgId),
              eq(memberships.status, "active"),
              inArray(memberships.role, DELEGATION_MANAGER_ROLES as ["owner", "admin"])
            )
          );
        if (recipients.length > 0) {
          await createNotifications(
            recipients.map((r) => ({
              recipientUserId: r.userId,
              type: "collaboration_updated",
              title: `${fromName ?? "Your collaborator"} updated the ${describeFields(fields)}`,
              body: `"${notice.title}"`,
              entityType: "task",
              entityId: notice.taskId,
              recipientKind: "member" as const,
              meta: { taskId: notice.taskId, delegationId: notice.delegationId, fields },
            }))
          );
        }
      } catch (err) {
        console.warn("[collaborations] update notification warning:", err);
      }
    }
  }
  return { ok: true, data: { sharedWith: edges.length } };
}

/** Whether any other attachment still uses a stored object (shared description or conversation files). */
export async function storedObjectStillUsed(db: DbExecutor, storagePath: string, exceptAttachmentId: string): Promise<boolean> {
  const [description] = await db
    .select({ id: taskDescriptionAttachment.id })
    .from(taskDescriptionAttachment)
    .where(and(eq(taskDescriptionAttachment.storagePath, storagePath), ne(taskDescriptionAttachment.id, exceptAttachmentId)))
    .limit(1);
  if (description) return true;
  const [conversation] = await db
    .select({ id: taskConversationAttachment.id })
    .from(taskConversationAttachment)
    .where(eq(taskConversationAttachment.storagePath, storagePath))
    .limit(1);
  return Boolean(conversation);
}
