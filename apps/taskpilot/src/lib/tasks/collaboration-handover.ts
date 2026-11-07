import { and, desc, eq, inArray } from "drizzle-orm";
import {
  memberships,
  taskConversationAttachment,
  taskConversationMessages,
  taskDelegationEvents,
  taskDelegations,
  tasks,
} from "@/db/schema";
import { canUserReadMessage, resolveConversationAudience } from "@/lib/conversation/audience";
import { attributionForSeat } from "@/lib/conversation/audience-policy";
import { recordMessageAttribution } from "@/lib/conversation/attribution";
import { insertConversationHistory } from "@/lib/conversation/history";
import { createNotifications } from "@/lib/notifications/create";
import { RICHTEXT_MAX_PLAIN } from "@/lib/richtext/feature";
import { prepareRichText } from "@/lib/richtext/sanitize";
import type { CollaborationResult } from "@/lib/tasks/collaboration-service";
import {
  DELEGATION_MANAGER_ROLES,
  isUserAuthorizedInOrg,
  lockTaskDelegations,
  type LifecycleDb,
} from "@/lib/tasks/delegation-service";
import type { DbExecutor } from "@/lib/clone/db-executor";

/**
 * Hand over (design §5.5, D11): the organization that started several collaborations from one
 * task passes chosen files and a note from one of them to another, e.g. the materials partner's
 * delivery note to the labour partner it is about to start. Collaborations never see each other;
 * this is the only way anything crosses, always chosen by that organization, and it arrives as a
 * message in the receiving collaboration's conversation, recorded in its history.
 */

const MAX_FILES = 20;

type Collaboration = { delegationId: string; subtaskId: string; byOrgId: string; toOrgId: string; status: string };

/** Collaborations `delegatingOrgId` started from `parentTaskId`. */
async function siblingCollaborations(db: DbExecutor, parentTaskId: string, delegatingOrgId: string): Promise<Collaboration[]> {
  return db
    .select({
      delegationId: taskDelegations.id,
      subtaskId: tasks.id,
      byOrgId: taskDelegations.delegatedByOrgId,
      toOrgId: taskDelegations.delegatedToOrgId,
      status: taskDelegations.status,
    })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .where(and(eq(tasks.parentTaskId, parentTaskId), eq(taskDelegations.delegatedByOrgId, delegatingOrgId)));
}

async function loadTarget(db: DbExecutor, parentTaskId: string, delegationId: string) {
  const [row] = await db
    .select({
      delegationId: taskDelegations.id,
      subtaskId: tasks.id,
      byOrgId: taskDelegations.delegatedByOrgId,
      toOrgId: taskDelegations.delegatedToOrgId,
      status: taskDelegations.status,
      orgId: tasks.orgId,
    })
    .from(taskDelegations)
    .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
    .where(and(eq(taskDelegations.id, delegationId), eq(tasks.parentTaskId, parentTaskId)))
    .limit(1);
  return row ?? null;
}

export interface HandOverSource {
  delegationId: string;
  partnerOrgName: string | null;
  files: Array<{ id: string; fileName: string; sizeBytes: number; contentType: string | null; createdAt: Date }>;
}

/**
 * What can be handed over to a collaboration: the conversation files of this organization's
 * other collaborations from the same task that the caller can read (never a partner's internal
 * messages). Owners and admins of the delegating organization only.
 */
export async function listHandOverSources(
  db: DbExecutor,
  params: { parentTaskId: string; toDelegationId: string; actorUserId: string }
): Promise<CollaborationResult<HandOverSource[]>> {
  const target = await loadTarget(db, params.parentTaskId, params.toDelegationId);
  if (!target) return { ok: false, code: "NOT_A_COLLABORATION", error: "Collaboration not found" };
  if (!(await isUserAuthorizedInOrg(db, params.actorUserId, target.byOrgId, DELEGATION_MANAGER_ROLES))) {
    return { ok: false, code: "NOT_AUTHORIZED", error: "Only an owner or admin can hand over to this collaboration" };
  }
  const siblings = (await siblingCollaborations(db, params.parentTaskId, target.byOrgId)).filter(
    (c) => c.delegationId !== target.delegationId
  );
  const out: HandOverSource[] = [];
  for (const c of siblings) {
    const rows = await db
      .select({
        id: taskConversationAttachment.id,
        messageId: taskConversationAttachment.messageId,
        fileName: taskConversationAttachment.fileName,
        sizeBytes: taskConversationAttachment.sizeBytes,
        contentType: taskConversationAttachment.contentType,
        createdAt: taskConversationAttachment.createdAt,
      })
      .from(taskConversationAttachment)
      .innerJoin(taskConversationMessages, eq(taskConversationMessages.id, taskConversationAttachment.messageId))
      .where(eq(taskConversationMessages.taskId, c.subtaskId))
      .orderBy(desc(taskConversationAttachment.createdAt));
    const files: HandOverSource["files"] = [];
    for (const r of rows) {
      if (await canUserReadMessage(db, { taskId: c.subtaskId, userId: params.actorUserId, messageId: r.messageId, taskOrgId: target.orgId })) {
        files.push({ id: r.id, fileName: r.fileName, sizeBytes: r.sizeBytes, contentType: r.contentType, createdAt: r.createdAt });
      }
    }
    const [names] = await db
      .select({ name: taskDelegations.toOrgName })
      .from(taskDelegations)
      .where(eq(taskDelegations.id, c.delegationId))
      .limit(1);
    out.push({ delegationId: c.delegationId, partnerOrgName: names?.name ?? null, files });
  }
  return { ok: true, data: out };
}

/**
 * Hands chosen files (and a note) from one collaboration to another, as a message from the
 * caller in the receiving collaboration's conversation. The files are shared, not duplicated:
 * the attachment rows point at the same stored objects. The receiving partner is told unless the
 * collaboration is still on hold (it sees the message once it is started).
 */
export async function handOver(
  db: LifecycleDb,
  params: {
    parentTaskId: string;
    toDelegationId: string;
    fromDelegationId: string;
    actorUserId: string;
    note: string | null;
    attachmentIds: string[];
  }
): Promise<CollaborationResult<{ messageId: string; fileCount: number }>> {
  const { parentTaskId, actorUserId } = params;
  if (params.attachmentIds.length > MAX_FILES) {
    return { ok: false, code: "INVALID_STATE", error: `Hand over at most ${MAX_FILES} files at a time` };
  }
  const target = await loadTarget(db, parentTaskId, params.toDelegationId);
  const source = await loadTarget(db, parentTaskId, params.fromDelegationId);
  if (!target || !source || source.byOrgId !== target.byOrgId || source.delegationId === target.delegationId) {
    return { ok: false, code: "NOT_A_COLLABORATION", error: "Collaboration not found" };
  }
  if (!["on_hold", "pending", "active"].includes(target.status)) {
    return { ok: false, code: "INVALID_STATE", error: "This collaboration has ended" };
  }
  if (!(await isUserAuthorizedInOrg(db, actorUserId, target.byOrgId, DELEGATION_MANAGER_ROLES))) {
    return { ok: false, code: "NOT_AUTHORIZED", error: "Only an owner or admin can hand over to this collaboration" };
  }

  // Only files of the source collaboration's conversation that the caller can read.
  const files =
    params.attachmentIds.length === 0
      ? []
      : await db
          .select({ attachment: taskConversationAttachment })
          .from(taskConversationAttachment)
          .innerJoin(taskConversationMessages, eq(taskConversationMessages.id, taskConversationAttachment.messageId))
          .where(
            and(
              inArray(taskConversationAttachment.id, params.attachmentIds),
              eq(taskConversationMessages.taskId, source.subtaskId)
            )
          );
  if (files.length !== new Set(params.attachmentIds).size) {
    return { ok: false, code: "NOT_A_COLLABORATION", error: "File not found" };
  }
  for (const { attachment } of files) {
    if (!(await canUserReadMessage(db, { taskId: source.subtaskId, userId: actorUserId, messageId: attachment.messageId, taskOrgId: source.orgId }))) {
      return { ok: false, code: "NOT_A_COLLABORATION", error: "File not found" };
    }
  }

  const note = prepareRichText(params.note, { maxPlain: RICHTEXT_MAX_PLAIN.conversation, required: files.length === 0 });
  if (!note.ok) return { ok: false, code: "REASON_REQUIRED", error: files.length === 0 ? "Add a note or pick files to hand over" : note.error };
  const body = `<p><strong>Handed over</strong></p>${note.html}`;

  const audience = await resolveConversationAudience(db, target.subtaskId, actorUserId);
  if (!audience) return { ok: false, code: "NOT_AUTHORIZED", error: "You cannot post in this collaboration" };

  const messageId = await db.transaction(async (tx) => {
    await lockTaskDelegations(tx, target.subtaskId);
    const [message] = await tx
      .insert(taskConversationMessages)
      .values({ taskId: target.subtaskId, authorUserId: actorUserId, body, targetAudience: "all" })
      .returning({ id: taskConversationMessages.id });
    await recordMessageAttribution(tx, message.id, audience.viewer ? attributionForSeat(audience.viewer) : null);
    // The history helper is typed for the app's Drizzle transaction; this is one (it only inserts).
    await insertConversationHistory(tx as unknown as Parameters<typeof insertConversationHistory>[0], {
      taskId: target.subtaskId,
      messageId: message.id,
      editedByUserId: actorUserId,
      action: "created",
      previousBody: null,
      nextBody: body,
    });
    for (const { attachment: a } of files) {
      await tx.insert(taskConversationAttachment).values({
        messageId: message.id,
        storagePath: a.storagePath,
        storageProvider: a.storageProvider,
        storageConnectionId: a.storageConnectionId,
        externalFileId: a.externalFileId,
        externalUrl: a.externalUrl,
        checksum: a.checksum,
        fileName: a.fileName,
        contentType: a.contentType,
        sizeBytes: a.sizeBytes,
        uploadedByUserId: actorUserId,
      });
    }
    await tx.insert(taskDelegationEvents).values({
      delegationId: target.delegationId,
      taskId: target.subtaskId,
      event: "handed_over",
      actorUserId,
      actorOrgId: target.byOrgId,
      details: { fromDelegationId: source.delegationId, messageId: message.id, fileCount: files.length },
    });
    return message.id;
  });

  if (target.status !== "on_hold") {
    try {
      const recipients = await db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(
          and(
            eq(memberships.orgId, target.toOrgId),
            eq(memberships.status, "active"),
            inArray(memberships.role, DELEGATION_MANAGER_ROLES as ["owner", "admin"])
          )
        );
      const [task] = await db.select({ title: tasks.title, boardId: tasks.boardId }).from(tasks).where(eq(tasks.id, target.subtaskId)).limit(1);
      await createNotifications(
        recipients.map((r) => ({
          recipientUserId: r.userId,
          type: "collaboration_handed_over",
          title: "Something was handed over to you",
          body: `"${task?.title ?? "A collaboration"}": ${files.length} file${files.length === 1 ? "" : "s"}${note.html ? " and a note" : ""}`,
          entityType: "task",
          entityId: target.subtaskId,
          recipientKind: "member" as const,
          meta: { taskId: target.subtaskId, boardId: task?.boardId, delegationId: target.delegationId, tab: "conversation" },
        }))
      );
    } catch (err) {
      console.warn("[collaborations] hand-over notification warning:", err);
    }
  }
  return { ok: true, data: { messageId, fileCount: files.length } };
}
