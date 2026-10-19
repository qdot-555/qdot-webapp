/**
 * Maintain file_explorer_entries for customer-linked attachments.
 */

import { db } from "@/data/store";
import { ownerStaffVisibleMessageIds } from "@/lib/conversation/audience";
import {
  boards,
  fileExplorerEntries,
  taskConversationAttachment,
  taskConversationMessages,
  taskDelegationAttachment,
  taskDelegationHistory,
  taskDescriptionAttachment,
  taskDescriptionHistory,
  tasks,
  workspaces,
} from "@/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { loadTaskCustomersByTaskIds } from "@/lib/tasks/customers";
import { indianFyLabel, toIndianFy } from "@/lib/fy/indian";
import { pickCanonicalCustomerId } from "@/lib/files/names";
import { enqueueFileExplorerOp } from "@/lib/files/outbox";

export type AttachmentKind = "description" | "delegation" | "conversation";

export type AttachmentIndexSource = {
  orgId: string;
  workspaceId: string;
  boardId: string;
  taskId: string;
  attachmentKind: AttachmentKind;
  attachmentId: string;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
  storageProvider: string;
  externalUrl: string | null;
  uploadedAt: Date;
  uploadedByUserId: string | null;
  driveParentFolderId?: string | null;
};

async function resolveTaskContext(taskId: string): Promise<{
  orgId: string;
  workspaceId: string;
  boardId: string;
} | null> {
  const [row] = await db
    .select({
      boardId: tasks.boardId,
      workspaceId: boards.workspaceId,
      orgId: workspaces.orgId,
    })
    .from(tasks)
    .innerJoin(boards, eq(boards.id, tasks.boardId))
    .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
    .where(eq(tasks.id, taskId))
    .limit(1);
  if (!row?.orgId || !row.workspaceId || !row.boardId) return null;
  return { orgId: row.orgId, workspaceId: row.workspaceId, boardId: row.boardId };
}

/** Upsert index rows for an attachment across all linked customers. */
export async function upsertExplorerEntriesForAttachment(
  source: AttachmentIndexSource,
  customerIds: string[]
): Promise<void> {
  const uniqueCustomers = [...new Set(customerIds)];
  if (uniqueCustomers.length === 0) {
    await db
      .delete(fileExplorerEntries)
      .where(
        and(
          eq(fileExplorerEntries.orgId, source.orgId),
          eq(fileExplorerEntries.attachmentKind, source.attachmentKind),
          eq(fileExplorerEntries.attachmentId, source.attachmentId)
        )
      );
    return;
  }

  const fy = toIndianFy(source.uploadedAt);
  const stickyCanonical = await findStickyCanonicalCustomer(
    source.orgId,
    source.attachmentKind,
    source.attachmentId
  );
  const canonicalId =
    stickyCanonical && uniqueCustomers.includes(stickyCanonical)
      ? stickyCanonical
      : pickCanonicalCustomerId(uniqueCustomers)!;

  for (const customerId of uniqueCustomers) {
    const isCanonical = customerId === canonicalId;
    await db
      .insert(fileExplorerEntries)
      .values({
        orgId: source.orgId,
        customerId,
        fyKey: fy.key,
        fyLabel: fy.label || indianFyLabel(fy.key),
        attachmentKind: source.attachmentKind,
        attachmentId: source.attachmentId,
        taskId: source.taskId,
        boardId: source.boardId,
        workspaceId: source.workspaceId,
        fileName: source.fileName,
        contentType: source.contentType,
        sizeBytes: source.sizeBytes,
        storageProvider: source.storageProvider,
        externalUrl: source.externalUrl,
        uploadedAt: source.uploadedAt,
        uploadedByUserId: source.uploadedByUserId,
        isCanonical,
        driveParentFolderId: isCanonical ? source.driveParentFolderId ?? null : null,
        availability: "available",
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [
          fileExplorerEntries.orgId,
          fileExplorerEntries.customerId,
          fileExplorerEntries.attachmentKind,
          fileExplorerEntries.attachmentId,
        ],
        set: {
          fyKey: fy.key,
          fyLabel: indianFyLabel(fy.key),
          taskId: source.taskId,
          boardId: source.boardId,
          workspaceId: source.workspaceId,
          fileName: source.fileName,
          contentType: source.contentType,
          sizeBytes: source.sizeBytes,
          storageProvider: source.storageProvider,
          externalUrl: source.externalUrl,
          uploadedAt: source.uploadedAt,
          uploadedByUserId: source.uploadedByUserId,
          isCanonical,
          ...(isCanonical && source.driveParentFolderId
            ? { driveParentFolderId: source.driveParentFolderId }
            : {}),
          updatedAt: new Date(),
        },
      });
  }

  // Remove stale customer rows
  await db.delete(fileExplorerEntries).where(
    and(
      eq(fileExplorerEntries.orgId, source.orgId),
      eq(fileExplorerEntries.attachmentKind, source.attachmentKind),
      eq(fileExplorerEntries.attachmentId, source.attachmentId),
      sql`${fileExplorerEntries.customerId} NOT IN (${sql.join(
        uniqueCustomers.map((id) => sql`${id}::uuid`),
        sql`, `
      )})`
    )
  );

  if (source.storageProvider === "google_drive") {
    await enqueueFileExplorerOp({
      orgId: source.orgId,
      op: "drive_ensure_shortcuts",
      payload: {
        attachmentKind: source.attachmentKind,
        attachmentId: source.attachmentId,
        taskId: source.taskId,
        canonicalCustomerId: canonicalId,
        customerIds: uniqueCustomers,
        fyKey: fy.key,
        fileName: source.fileName,
      },
    });
  }
}

async function findStickyCanonicalCustomer(
  orgId: string,
  kind: AttachmentKind,
  attachmentId: string
): Promise<string | null> {
  const [row] = await db
    .select({ customerId: fileExplorerEntries.customerId })
    .from(fileExplorerEntries)
    .where(
      and(
        eq(fileExplorerEntries.orgId, orgId),
        eq(fileExplorerEntries.attachmentKind, kind),
        eq(fileExplorerEntries.attachmentId, attachmentId),
        eq(fileExplorerEntries.isCanonical, true)
      )
    )
    .limit(1);
  return row?.customerId ?? null;
}

/** After attachment rows are inserted, index them for the task's customers. */
export async function indexAttachmentsAfterCommit(input: {
  taskId: string;
  kind: AttachmentKind;
  attachmentIds: string[];
  driveParentByAttachmentId?: Map<string, string | null>;
}): Promise<void> {
  if (input.attachmentIds.length === 0) return;
  const ctx = await resolveTaskContext(input.taskId);
  if (!ctx) return;

  const customerMap = await loadTaskCustomersByTaskIds(db, [input.taskId]);
  const customerIds = (customerMap.get(input.taskId) ?? []).map((c) => c.id);
  if (customerIds.length === 0) return;

  if (input.kind === "description") {
    const rows = await db
      .select()
      .from(taskDescriptionAttachment)
      .where(inArray(taskDescriptionAttachment.id, input.attachmentIds));
    for (const row of rows) {
      await upsertExplorerEntriesForAttachment(
        {
          orgId: ctx.orgId,
          workspaceId: ctx.workspaceId,
          boardId: ctx.boardId,
          taskId: input.taskId,
          attachmentKind: "description",
          attachmentId: row.id,
          fileName: row.fileName,
          contentType: row.contentType,
          sizeBytes: Number(row.sizeBytes ?? 0),
          storageProvider: row.storageProvider ?? "supabase",
          externalUrl: row.externalUrl,
          uploadedAt: row.createdAt,
          uploadedByUserId: row.uploadedByUserId,
          driveParentFolderId: input.driveParentByAttachmentId?.get(row.id) ?? null,
        },
        customerIds
      );
    }
  } else if (input.kind === "conversation") {
    const all = await db
      .select()
      .from(taskConversationAttachment)
      .where(inArray(taskConversationAttachment.id, input.attachmentIds));
    // Only files of messages the owner's staff may read belong in its explorer.
    const ownerVisible = await ownerStaffVisibleMessageIds(db, input.taskId, all.map((r) => r.messageId));
    const rows = all.filter((r) => ownerVisible.has(r.messageId));
    for (const row of rows) {
      await upsertExplorerEntriesForAttachment(
        {
          orgId: ctx.orgId,
          workspaceId: ctx.workspaceId,
          boardId: ctx.boardId,
          taskId: input.taskId,
          attachmentKind: "conversation",
          attachmentId: row.id,
          fileName: row.fileName,
          contentType: row.contentType,
          sizeBytes: Number(row.sizeBytes ?? 0),
          storageProvider: row.storageProvider ?? "supabase",
          externalUrl: row.externalUrl,
          uploadedAt: row.createdAt,
          uploadedByUserId: row.uploadedByUserId,
          driveParentFolderId: input.driveParentByAttachmentId?.get(row.id) ?? null,
        },
        customerIds
      );
    }
  } else {
    const rows = await db
      .select()
      .from(taskDelegationAttachment)
      .where(inArray(taskDelegationAttachment.id, input.attachmentIds));
    for (const row of rows) {
      await upsertExplorerEntriesForAttachment(
        {
          orgId: ctx.orgId,
          workspaceId: ctx.workspaceId,
          boardId: ctx.boardId,
          taskId: input.taskId,
          attachmentKind: "delegation",
          attachmentId: row.id,
          fileName: row.fileName,
          contentType: row.contentType,
          sizeBytes: Number(row.sizeBytes ?? 0),
          storageProvider: row.storageProvider ?? "supabase",
          externalUrl: row.externalUrl,
          uploadedAt: row.createdAt,
          uploadedByUserId: row.uploadedByUserId,
          driveParentFolderId: input.driveParentByAttachmentId?.get(row.id) ?? null,
        },
        customerIds
      );
    }
  }
}

export async function deleteExplorerEntriesForAttachment(input: {
  orgId?: string;
  attachmentKind: AttachmentKind;
  attachmentId: string;
}): Promise<void> {
  const rows = await db
    .select()
    .from(fileExplorerEntries)
    .where(
      and(
        eq(fileExplorerEntries.attachmentKind, input.attachmentKind),
        eq(fileExplorerEntries.attachmentId, input.attachmentId),
        ...(input.orgId ? [eq(fileExplorerEntries.orgId, input.orgId)] : [])
      )
    );

  if (rows.length === 0) return;
  const orgId = rows[0]!.orgId;

  for (const row of rows) {
    if (row.driveShortcutFileId) {
      await enqueueFileExplorerOp({
        orgId,
        op: "drive_trash_shortcut",
        payload: { driveShortcutFileId: row.driveShortcutFileId },
      });
    }
  }

  // Canonical Drive file is trashed by existing attachment DELETE storage remove.
  await db
    .delete(fileExplorerEntries)
    .where(
      and(
        eq(fileExplorerEntries.attachmentKind, input.attachmentKind),
        eq(fileExplorerEntries.attachmentId, input.attachmentId)
      )
    );
}

/**
 * Reconcile explorer index when task customers change.
 */
export async function syncExplorerForTaskCustomers(
  taskId: string,
  nextCustomerIds: string[]
): Promise<void> {
  const ctx = await resolveTaskContext(taskId);
  if (!ctx) return;

  const uniqueNext = [...new Set(nextCustomerIds)];
  const existing = await db
    .select()
    .from(fileExplorerEntries)
    .where(
      and(eq(fileExplorerEntries.orgId, ctx.orgId), eq(fileExplorerEntries.taskId, taskId))
    );

  if (uniqueNext.length === 0) {
    // Last customer removed → drop index + move Drive files back to board
    const attachmentKeys = new Map<string, { kind: AttachmentKind; id: string }>();
    for (const row of existing) {
      attachmentKeys.set(`${row.attachmentKind}:${row.attachmentId}`, {
        kind: row.attachmentKind as AttachmentKind,
        id: row.attachmentId,
      });
    }
    for (const key of attachmentKeys.values()) {
      await enqueueFileExplorerOp({
        orgId: ctx.orgId,
        op: "drive_move_to_board",
        payload: {
          attachmentKind: key.kind,
          attachmentId: key.id,
          taskId,
          boardId: ctx.boardId,
          workspaceId: ctx.workspaceId,
        },
      });
    }
    await db
      .delete(fileExplorerEntries)
      .where(
        and(eq(fileExplorerEntries.orgId, ctx.orgId), eq(fileExplorerEntries.taskId, taskId))
      );
    return;
  }

  // Group existing by attachment
  const byAttachment = new Map<string, typeof existing>();
  for (const row of existing) {
    const k = `${row.attachmentKind}:${row.attachmentId}`;
    const list = byAttachment.get(k) ?? [];
    list.push(row);
    byAttachment.set(k, list);
  }

  // Also load attachments that exist but aren't indexed yet
  const descHist = await db
    .select({ id: taskDescriptionHistory.id })
    .from(taskDescriptionHistory)
    .where(eq(taskDescriptionHistory.taskId, taskId));
  const histIds = descHist.map((h) => h.id);
  if (histIds.length > 0) {
    const atts = await db
      .select()
      .from(taskDescriptionAttachment)
      .where(inArray(taskDescriptionAttachment.descriptionHistoryId, histIds));
    for (const att of atts) {
      await upsertExplorerEntriesForAttachment(
        {
          orgId: ctx.orgId,
          workspaceId: ctx.workspaceId,
          boardId: ctx.boardId,
          taskId,
          attachmentKind: "description",
          attachmentId: att.id,
          fileName: att.fileName,
          contentType: att.contentType,
          sizeBytes: Number(att.sizeBytes ?? 0),
          storageProvider: att.storageProvider ?? "supabase",
          externalUrl: att.externalUrl,
          uploadedAt: att.createdAt,
          uploadedByUserId: att.uploadedByUserId,
        },
        uniqueNext
      );
    }
  }

  const delHist = await db
    .select({ id: taskDelegationHistory.id })
    .from(taskDelegationHistory)
    .where(eq(taskDelegationHistory.taskId, taskId));
  const delIds = delHist.map((h) => h.id);
  if (delIds.length > 0) {
    const atts = await db
      .select()
      .from(taskDelegationAttachment)
      .where(inArray(taskDelegationAttachment.delegationHistoryId, delIds));
    for (const att of atts) {
      await upsertExplorerEntriesForAttachment(
        {
          orgId: ctx.orgId,
          workspaceId: ctx.workspaceId,
          boardId: ctx.boardId,
          taskId,
          attachmentKind: "delegation",
          attachmentId: att.id,
          fileName: att.fileName,
          contentType: att.contentType,
          sizeBytes: Number(att.sizeBytes ?? 0),
          storageProvider: att.storageProvider ?? "supabase",
          externalUrl: att.externalUrl,
          uploadedAt: att.createdAt,
          uploadedByUserId: att.uploadedByUserId,
        },
        uniqueNext
      );
    }
  }

  const convMsgs = await db
    .select({ id: taskConversationMessages.id })
    .from(taskConversationMessages)
    .where(eq(taskConversationMessages.taskId, taskId));
  const ownerVisibleConv = await ownerStaffVisibleMessageIds(db, taskId, convMsgs.map((m) => m.id));
  const convIds = convMsgs.map((m) => m.id).filter((id) => ownerVisibleConv.has(id));
  if (convIds.length > 0) {
    const atts = await db
      .select()
      .from(taskConversationAttachment)
      .where(inArray(taskConversationAttachment.messageId, convIds));
    for (const att of atts) {
      await upsertExplorerEntriesForAttachment(
        {
          orgId: ctx.orgId,
          workspaceId: ctx.workspaceId,
          boardId: ctx.boardId,
          taskId,
          attachmentKind: "conversation",
          attachmentId: att.id,
          fileName: att.fileName,
          contentType: att.contentType,
          sizeBytes: Number(att.sizeBytes ?? 0),
          storageProvider: att.storageProvider ?? "supabase",
          externalUrl: att.externalUrl,
          uploadedAt: att.createdAt,
          uploadedByUserId: att.uploadedByUserId,
        },
        uniqueNext
      );
    }
  }

  // Re-canonicalization when canonical customer was removed
  for (const [, rows] of byAttachment) {
    const stillHasCanonical = rows.some((r) => r.isCanonical && uniqueNext.includes(r.customerId));
    if (!stillHasCanonical && rows[0]) {
      await enqueueFileExplorerOp({
        orgId: ctx.orgId,
        op: "drive_recanonicalize",
        payload: {
          attachmentKind: rows[0].attachmentKind,
          attachmentId: rows[0].attachmentId,
          taskId,
          customerIds: uniqueNext,
          fyKey: rows[0].fyKey,
          fileName: rows[0].fileName,
        },
      });
    }
  }
}

export async function deleteExplorerEntriesForTask(taskId: string): Promise<void> {
  const rows = await db
    .select()
    .from(fileExplorerEntries)
    .where(eq(fileExplorerEntries.taskId, taskId));
  if (rows.length === 0) return;
  const orgId = rows[0]!.orgId;
  for (const row of rows) {
    if (row.driveShortcutFileId) {
      await enqueueFileExplorerOp({
        orgId,
        op: "drive_trash_shortcut",
        payload: { driveShortcutFileId: row.driveShortcutFileId },
      });
    }
  }
  await db.delete(fileExplorerEntries).where(eq(fileExplorerEntries.taskId, taskId));
}

export async function deleteExplorerEntriesForBoard(boardId: string): Promise<void> {
  const rows = await db
    .select()
    .from(fileExplorerEntries)
    .where(eq(fileExplorerEntries.boardId, boardId));
  if (rows.length === 0) return;
  const orgId = rows[0]!.orgId;
  for (const row of rows) {
    if (row.driveShortcutFileId) {
      await enqueueFileExplorerOp({
        orgId,
        op: "drive_trash_shortcut",
        payload: { driveShortcutFileId: row.driveShortcutFileId },
      });
    }
  }
  await db.delete(fileExplorerEntries).where(eq(fileExplorerEntries.boardId, boardId));
}

export async function customerHasExplorerEntries(customerId: string): Promise<boolean> {
  const [row] = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(fileExplorerEntries)
    .where(eq(fileExplorerEntries.customerId, customerId));
  return Number(row?.c ?? 0) > 0;
}
