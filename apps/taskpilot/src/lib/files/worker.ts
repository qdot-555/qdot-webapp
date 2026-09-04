/**
 * Process file explorer outbox jobs (Drive shortcuts, moves, probes).
 */

import { db } from "@/data/store";
import {
  fileExplorerEntries,
  taskConversationAttachment,
  taskDelegationAttachment,
  taskDescriptionAttachment,
} from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getActiveStorageConnection } from "@/lib/storage/connections";
import {
  driveCreateShortcut,
  driveGetMeta,
  driveMoveFile,
  driveTrashFile,
} from "@/lib/storage/adapters/google-drive/client";
import { getFreshAccessToken } from "@/lib/storage/adapters/google-drive/tokens";
import {
  resolveBoardFolder,
  resolveCustomerFyFolder,
} from "@/lib/storage/adapters/google-drive/folders";
import { pickCanonicalCustomerId } from "@/lib/files/names";
import {
  claimOutboxJobs,
  markOutboxFailed,
  markOutboxSucceeded,
  type ClaimedOutboxJob,
} from "@/lib/files/outbox";
import type { StorageScope } from "@/lib/storage/types";

async function loadExternalFileId(
  kind: string,
  attachmentId: string
): Promise<{ externalFileId: string | null; fileName: string; connectionId: string | null }> {
  if (kind === "description") {
    const [row] = await db
      .select({
        externalFileId: taskDescriptionAttachment.externalFileId,
        fileName: taskDescriptionAttachment.fileName,
        connectionId: taskDescriptionAttachment.storageConnectionId,
      })
      .from(taskDescriptionAttachment)
      .where(eq(taskDescriptionAttachment.id, attachmentId))
      .limit(1);
    return {
      externalFileId: row?.externalFileId ?? null,
      fileName: row?.fileName ?? "file",
      connectionId: row?.connectionId ?? null,
    };
  }
  if (kind === "conversation") {
    const [row] = await db
      .select({
        externalFileId: taskConversationAttachment.externalFileId,
        fileName: taskConversationAttachment.fileName,
        connectionId: taskConversationAttachment.storageConnectionId,
      })
      .from(taskConversationAttachment)
      .where(eq(taskConversationAttachment.id, attachmentId))
      .limit(1);
    return {
      externalFileId: row?.externalFileId ?? null,
      fileName: row?.fileName ?? "file",
      connectionId: row?.connectionId ?? null,
    };
  }
  const [row] = await db
    .select({
      externalFileId: taskDelegationAttachment.externalFileId,
      fileName: taskDelegationAttachment.fileName,
      connectionId: taskDelegationAttachment.storageConnectionId,
    })
    .from(taskDelegationAttachment)
    .where(eq(taskDelegationAttachment.id, attachmentId))
    .limit(1);
  return {
    externalFileId: row?.externalFileId ?? null,
    fileName: row?.fileName ?? "file",
    connectionId: row?.connectionId ?? null,
  };
}

async function processJob(job: ClaimedOutboxJob): Promise<void> {
  const p = job.payload;

  if (job.op === "drive_trash_shortcut") {
    const shortcutId = String(p.driveShortcutFileId ?? "");
    if (!shortcutId) return;
    const conn = await getActiveStorageConnection(job.orgId);
    if (!conn) return;
    const token = await getFreshAccessToken(conn);
    await driveTrashFile(token, shortcutId);
    return;
  }

  if (job.op === "drive_ensure_shortcuts") {
    const attachmentKind = String(p.attachmentKind);
    const attachmentId = String(p.attachmentId);
    const canonicalCustomerId = String(p.canonicalCustomerId);
    const customerIds = (p.customerIds as string[]) ?? [];
    const fyKey = String(p.fyKey);
    const fileName = String(p.fileName ?? "file");
    const { externalFileId } = await loadExternalFileId(attachmentKind, attachmentId);
    if (!externalFileId) return;

    const conn = await getActiveStorageConnection(job.orgId);
    if (!conn) return;
    const token = await getFreshAccessToken(conn);

    for (const customerId of customerIds) {
      if (customerId === canonicalCustomerId) continue;
      const [existing] = await db
        .select()
        .from(fileExplorerEntries)
        .where(
          and(
            eq(fileExplorerEntries.orgId, job.orgId),
            eq(fileExplorerEntries.customerId, customerId),
            eq(fileExplorerEntries.attachmentKind, attachmentKind),
            eq(fileExplorerEntries.attachmentId, attachmentId)
          )
        )
        .limit(1);
      if (existing?.driveShortcutFileId) {
        try {
          const meta = await driveGetMeta(token, existing.driveShortcutFileId);
          if (!meta.trashed) continue;
        } catch {
          // recreate
        }
      }
      const folder = await resolveCustomerFyFolder(conn, { customerId, fyKey });
      const shortcut = await driveCreateShortcut(token, {
        name: fileName,
        parentId: folder.externalFolderId,
        targetFileId: externalFileId,
        appProperties: {
          taskpilotOrgId: job.orgId,
          taskpilotShortcut: "1",
          taskpilotAttachmentId: attachmentId,
        },
      });
      await db
        .update(fileExplorerEntries)
        .set({
          driveShortcutFileId: shortcut.id,
          driveParentFolderId: folder.externalFolderId,
          availability: "available",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(fileExplorerEntries.orgId, job.orgId),
            eq(fileExplorerEntries.customerId, customerId),
            eq(fileExplorerEntries.attachmentKind, attachmentKind),
            eq(fileExplorerEntries.attachmentId, attachmentId)
          )
        );
    }
    return;
  }

  if (job.op === "drive_recanonicalize") {
    const attachmentKind = String(p.attachmentKind);
    const attachmentId = String(p.attachmentId);
    const customerIds = (p.customerIds as string[]) ?? [];
    const fyKey = String(p.fyKey);
    const fileName = String(p.fileName ?? "file");
    const newCanonical = pickCanonicalCustomerId(customerIds);
    if (!newCanonical) return;
    const { externalFileId } = await loadExternalFileId(attachmentKind, attachmentId);
    if (!externalFileId) return;
    const conn = await getActiveStorageConnection(job.orgId);
    if (!conn) return;
    const token = await getFreshAccessToken(conn);
    const folder = await resolveCustomerFyFolder(conn, {
      customerId: newCanonical,
      fyKey,
    });
    let oldParent: string | null = null;
    try {
      const meta = await driveGetMeta(token, externalFileId);
      oldParent = meta.parents?.[0] ?? null;
    } catch {
      oldParent = null;
    }
    await driveMoveFile(token, externalFileId, folder.externalFolderId, oldParent, {
      taskpilotCustomerId: newCanonical,
      taskpilotFyKey: fyKey,
    });

    await db
      .update(fileExplorerEntries)
      .set({ isCanonical: false, updatedAt: new Date() })
      .where(
        and(
          eq(fileExplorerEntries.orgId, job.orgId),
          eq(fileExplorerEntries.attachmentKind, attachmentKind),
          eq(fileExplorerEntries.attachmentId, attachmentId)
        )
      );
    await db
      .update(fileExplorerEntries)
      .set({
        isCanonical: true,
        driveParentFolderId: folder.externalFolderId,
        driveShortcutFileId: null,
        availability: "available",
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(fileExplorerEntries.orgId, job.orgId),
          eq(fileExplorerEntries.customerId, newCanonical),
          eq(fileExplorerEntries.attachmentKind, attachmentKind),
          eq(fileExplorerEntries.attachmentId, attachmentId)
        )
      );

    // Ensure shortcuts for remaining non-canonical
    for (const customerId of customerIds) {
      if (customerId === newCanonical) continue;
      const fyFolder = await resolveCustomerFyFolder(conn, { customerId, fyKey });
      const shortcut = await driveCreateShortcut(token, {
        name: fileName,
        parentId: fyFolder.externalFolderId,
        targetFileId: externalFileId,
      });
      await db
        .update(fileExplorerEntries)
        .set({
          driveShortcutFileId: shortcut.id,
          driveParentFolderId: fyFolder.externalFolderId,
          isCanonical: false,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(fileExplorerEntries.orgId, job.orgId),
            eq(fileExplorerEntries.customerId, customerId),
            eq(fileExplorerEntries.attachmentKind, attachmentKind),
            eq(fileExplorerEntries.attachmentId, attachmentId)
          )
        );
    }
    return;
  }

  if (job.op === "drive_move_to_board") {
    const attachmentKind = String(p.attachmentKind);
    const attachmentId = String(p.attachmentId);
    const taskId = String(p.taskId);
    const boardId = String(p.boardId);
    const workspaceId = String(p.workspaceId);
    const { externalFileId } = await loadExternalFileId(attachmentKind, attachmentId);
    if (!externalFileId) return;
    const conn = await getActiveStorageConnection(job.orgId);
    if (!conn) return;
    const token = await getFreshAccessToken(conn);
    const scope: StorageScope = {
      orgId: job.orgId,
      workspaceId,
      boardId,
      taskId,
      kind: attachmentKind as "description" | "delegation" | "conversation",
      uploaderUserId: "",
    };
    const boardFolder = await resolveBoardFolder(conn, scope);
    let oldParent: string | null = null;
    try {
      const meta = await driveGetMeta(token, externalFileId);
      oldParent = meta.parents?.[0] ?? null;
    } catch {
      oldParent = null;
    }
    await driveMoveFile(token, externalFileId, boardFolder.externalFolderId, oldParent);
    return;
  }

  if (job.op === "availability_probe") {
    const entryId = String(p.entryId ?? "");
    if (!entryId) return;
    const [entry] = await db
      .select()
      .from(fileExplorerEntries)
      .where(eq(fileExplorerEntries.id, entryId))
      .limit(1);
    if (!entry || entry.storageProvider !== "google_drive") return;
    const { externalFileId } = await loadExternalFileId(
      entry.attachmentKind,
      entry.attachmentId
    );
    if (!externalFileId) {
      await db
        .update(fileExplorerEntries)
        .set({ availability: "missing_external", updatedAt: new Date() })
        .where(eq(fileExplorerEntries.id, entryId));
      return;
    }
    const conn = await getActiveStorageConnection(job.orgId);
    if (!conn) return;
    const token = await getFreshAccessToken(conn);
    try {
      const meta = await driveGetMeta(token, externalFileId);
      if (meta.trashed) {
        await db
          .update(fileExplorerEntries)
          .set({ availability: "missing_external", updatedAt: new Date() })
          .where(eq(fileExplorerEntries.id, entryId));
      } else {
        await db
          .update(fileExplorerEntries)
          .set({ availability: "available", updatedAt: new Date() })
          .where(eq(fileExplorerEntries.id, entryId));
      }
    } catch {
      await db
        .update(fileExplorerEntries)
        .set({ availability: "missing_external", updatedAt: new Date() })
        .where(eq(fileExplorerEntries.id, entryId));
    }
  }
}

export async function processFileExplorerOutbox(limit = 25): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
}> {
  const jobs = await claimOutboxJobs(limit);
  let succeeded = 0;
  let failed = 0;
  for (const job of jobs) {
    try {
      await processJob(job);
      await markOutboxSucceeded(job.id);
      succeeded++;
    } catch (e) {
      await markOutboxFailed(job.id, job.attempts, e instanceof Error ? e.message : String(e));
      failed++;
    }
  }
  return { processed: jobs.length, succeeded, failed };
}
