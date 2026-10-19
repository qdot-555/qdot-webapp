/**
 * Org backfill: index phase then Drive remap phase.
 */

import { db } from "@/data/store";
import {
  fileExplorerBackfillCheckpoint,
  fileExplorerEntries,
  taskCustomers,
  taskDelegationAttachment,
  taskDescriptionAttachment,
} from "@/db/schema";
import { and, eq, gt, sql } from "drizzle-orm";
import { upsertExplorerEntriesForAttachment } from "@/lib/files/index-writer";
import { ownerStaffVisibleMessageIds } from "@/lib/conversation/audience";
import { enqueueFileExplorerOp } from "@/lib/files/outbox";
import { getActiveStorageConnection } from "@/lib/storage/connections";
import {
  driveGetMeta,
  driveMoveFile,
} from "@/lib/storage/adapters/google-drive/client";
import { getFreshAccessToken } from "@/lib/storage/adapters/google-drive/tokens";
import { resolveCustomerFyFolder } from "@/lib/storage/adapters/google-drive/folders";
import { pickCanonicalCustomerId } from "@/lib/files/names";

const INDEX_BATCH = 100;
const REMAP_BATCH = 25;

export async function ensureBackfillCheckpoint(orgId: string) {
  const [existing] = await db
    .select()
    .from(fileExplorerBackfillCheckpoint)
    .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId))
    .limit(1);
  if (existing) return existing;
  const [row] = await db
    .insert(fileExplorerBackfillCheckpoint)
    .values({ orgId, phase: "index", stats: { indexed: 0, remapped: 0 } })
    .returning();
  return row!;
}

/** Read-only phase lookup — does not insert checkpoints (GET-safe). */
export async function getBackfillPhase(orgId: string): Promise<string | null> {
  const [existing] = await db
    .select({ phase: fileExplorerBackfillCheckpoint.phase })
    .from(fileExplorerBackfillCheckpoint)
    .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId))
    .limit(1);
  return existing?.phase ?? null;
}

export async function startOrResumeBackfill(orgId: string): Promise<{ phase: string }> {
  const cp = await ensureBackfillCheckpoint(orgId);
  if (cp.phase === "done") {
    await db
      .update(fileExplorerBackfillCheckpoint)
      .set({
        phase: "index",
        cursorKind: null,
        cursorId: null,
        stats: { indexed: 0, remapped: 0, restartedAt: new Date().toISOString() },
        updatedAt: new Date(),
      })
      .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId));
    return { phase: "index" };
  }
  return { phase: cp.phase };
}

type AttRow = {
  kind: "description" | "delegation" | "conversation";
  id: string;
  taskId: string;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
  storageProvider: string;
  externalUrl: string | null;
  uploadedAt: Date;
  uploadedByUserId: string | null;
  boardId: string;
  workspaceId: string;
  orgId: string;
  /** Conversation attachments: the parent message (its audience decides who may see the file). */
  messageId?: string;
};

async function fetchNextDescriptionBatch(orgId: string, cursorId: string | null): Promise<AttRow[]> {
  const result = await db.execute<Record<string, unknown>>(sql`
    SELECT
      a.id::text AS id,
      h.task_id::text AS task_id,
      a.file_name AS file_name,
      a.content_type AS content_type,
      a.size_bytes AS size_bytes,
      a.storage_provider AS storage_provider,
      a.external_url AS external_url,
      a.created_at AS uploaded_at,
      a.uploaded_by_user_id::text AS uploaded_by_user_id,
      t.board_id::text AS board_id,
      b.workspace_id::text AS workspace_id,
      w.org_id::text AS org_id
    FROM task_description_attachment a
    INNER JOIN task_description_history h ON h.id = a.description_history_id
    INNER JOIN tasks t ON t.id = h.task_id
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN workspaces w ON w.id = b.workspace_id
    WHERE w.org_id = ${orgId}::uuid
      AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id)
      ${cursorId ? sql`AND a.id > ${cursorId}::uuid` : sql``}
    ORDER BY a.id ASC
    LIMIT ${INDEX_BATCH}
  `);
  return (Array.from(result) as unknown as Array<Record<string, unknown>>).map((r) => ({
    kind: "description" as const,
    id: String(r.id),
    taskId: String(r.task_id),
    fileName: String(r.file_name),
    contentType: (r.content_type as string) ?? null,
    sizeBytes: Number(r.size_bytes ?? 0),
    storageProvider: String(r.storage_provider ?? "supabase"),
    externalUrl: (r.external_url as string) ?? null,
    uploadedAt: new Date(String(r.uploaded_at)),
    uploadedByUserId: (r.uploaded_by_user_id as string) ?? null,
    boardId: String(r.board_id),
    workspaceId: String(r.workspace_id),
    orgId: String(r.org_id),
  }));
}

async function fetchNextDelegationBatch(orgId: string, cursorId: string | null): Promise<AttRow[]> {
  const result = await db.execute<Record<string, unknown>>(sql`
    SELECT
      a.id::text AS id,
      h.task_id::text AS task_id,
      a.file_name AS file_name,
      a.content_type AS content_type,
      a.size_bytes AS size_bytes,
      a.storage_provider AS storage_provider,
      a.external_url AS external_url,
      a.created_at AS uploaded_at,
      a.uploaded_by_user_id::text AS uploaded_by_user_id,
      t.board_id::text AS board_id,
      b.workspace_id::text AS workspace_id,
      w.org_id::text AS org_id
    FROM task_delegation_attachment a
    INNER JOIN task_delegation_history h ON h.id = a.delegation_history_id
    INNER JOIN tasks t ON t.id = h.task_id
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN workspaces w ON w.id = b.workspace_id
    WHERE w.org_id = ${orgId}::uuid
      AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id)
      ${cursorId ? sql`AND a.id > ${cursorId}::uuid` : sql``}
    ORDER BY a.id ASC
    LIMIT ${INDEX_BATCH}
  `);
  return (Array.from(result) as unknown as Array<Record<string, unknown>>).map((r) => ({
    kind: "delegation" as const,
    id: String(r.id),
    taskId: String(r.task_id),
    fileName: String(r.file_name),
    contentType: (r.content_type as string) ?? null,
    sizeBytes: Number(r.size_bytes ?? 0),
    storageProvider: String(r.storage_provider ?? "supabase"),
    externalUrl: (r.external_url as string) ?? null,
    uploadedAt: new Date(String(r.uploaded_at)),
    uploadedByUserId: (r.uploaded_by_user_id as string) ?? null,
    boardId: String(r.board_id),
    workspaceId: String(r.workspace_id),
    orgId: String(r.org_id),
  }));
}

async function fetchNextConversationBatch(orgId: string, cursorId: string | null): Promise<AttRow[]> {
  const result = await db.execute<Record<string, unknown>>(sql`
    SELECT
      a.id::text AS id,
      m.id::text AS message_id,
      m.task_id::text AS task_id,
      a.file_name AS file_name,
      a.content_type AS content_type,
      a.size_bytes AS size_bytes,
      a.storage_provider AS storage_provider,
      a.external_url AS external_url,
      a.created_at AS uploaded_at,
      a.uploaded_by_user_id::text AS uploaded_by_user_id,
      t.board_id::text AS board_id,
      b.workspace_id::text AS workspace_id,
      w.org_id::text AS org_id
    FROM task_conversation_attachment a
    INNER JOIN task_conversation_messages m ON m.id = a.message_id
    INNER JOIN tasks t ON t.id = m.task_id
    INNER JOIN boards b ON b.id = t.board_id
    INNER JOIN workspaces w ON w.id = b.workspace_id
    WHERE w.org_id = ${orgId}::uuid
      AND EXISTS (SELECT 1 FROM task_customers tc WHERE tc.task_id = t.id)
      ${cursorId ? sql`AND a.id > ${cursorId}::uuid` : sql``}
    ORDER BY a.id ASC
    LIMIT ${INDEX_BATCH}
  `);
  return (Array.from(result) as unknown as Array<Record<string, unknown>>).map((r) => ({
    kind: "conversation" as const,
    id: String(r.id),
    messageId: String(r.message_id),
    taskId: String(r.task_id),
    fileName: String(r.file_name),
    contentType: (r.content_type as string) ?? null,
    sizeBytes: Number(r.size_bytes ?? 0),
    storageProvider: String(r.storage_provider ?? "supabase"),
    externalUrl: (r.external_url as string) ?? null,
    uploadedAt: new Date(String(r.uploaded_at)),
    uploadedByUserId: (r.uploaded_by_user_id as string) ?? null,
    boardId: String(r.board_id),
    workspaceId: String(r.workspace_id),
    orgId: String(r.org_id),
  }));
}

async function customerIdsForTask(taskId: string): Promise<string[]> {
  const rows = await db
    .select({ customerId: taskCustomers.customerId })
    .from(taskCustomers)
    .where(eq(taskCustomers.taskId, taskId));
  return rows.map((r) => r.customerId);
}

export async function advanceBackfillForOrg(orgId: string): Promise<{
  phase: string;
  indexed: number;
  remapped: number;
}> {
  const cp = await ensureBackfillCheckpoint(orgId);
  const stats = (cp.stats ?? {}) as Record<string, number>;
  let indexed = Number(stats.indexed ?? 0);
  let remapped = Number(stats.remapped ?? 0);

  if (cp.phase === "index") {
    const cursorKind = cp.cursorKind ?? "description";
    const cursorId = cp.cursorId;

    if (cursorKind === "description") {
      const batch = await fetchNextDescriptionBatch(orgId, cursorId);
      if (batch.length === 0) {
        await db
          .update(fileExplorerBackfillCheckpoint)
          .set({
            cursorKind: "delegation",
            cursorId: null,
            updatedAt: new Date(),
          })
          .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId));
        return { phase: "index", indexed, remapped };
      }
      for (const att of batch) {
        const customers = await customerIdsForTask(att.taskId);
        await upsertExplorerEntriesForAttachment(
          {
            orgId: att.orgId,
            workspaceId: att.workspaceId,
            boardId: att.boardId,
            taskId: att.taskId,
            attachmentKind: att.kind,
            attachmentId: att.id,
            fileName: att.fileName,
            contentType: att.contentType,
            sizeBytes: att.sizeBytes,
            storageProvider: att.storageProvider,
            externalUrl: att.externalUrl,
            uploadedAt: att.uploadedAt,
            uploadedByUserId: att.uploadedByUserId,
          },
          customers
        );
        indexed++;
      }
      await db
        .update(fileExplorerBackfillCheckpoint)
        .set({
          cursorKind: "description",
          cursorId: batch[batch.length - 1]!.id,
          stats: { ...stats, indexed, remapped },
          updatedAt: new Date(),
        })
        .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId));
      return { phase: "index", indexed, remapped };
    }

    // delegation
    if (cursorKind === "delegation") {
      const batch = await fetchNextDelegationBatch(orgId, cursorId);
      if (batch.length === 0) {
        await db
          .update(fileExplorerBackfillCheckpoint)
          .set({
            cursorKind: "conversation",
            cursorId: null,
            updatedAt: new Date(),
          })
          .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId));
        return { phase: "index", indexed, remapped };
      }
      for (const att of batch) {
        const customers = await customerIdsForTask(att.taskId);
        await upsertExplorerEntriesForAttachment(
          {
            orgId: att.orgId,
            workspaceId: att.workspaceId,
            boardId: att.boardId,
            taskId: att.taskId,
            attachmentKind: att.kind,
            attachmentId: att.id,
            fileName: att.fileName,
            contentType: att.contentType,
            sizeBytes: att.sizeBytes,
            storageProvider: att.storageProvider,
            externalUrl: att.externalUrl,
            uploadedAt: att.uploadedAt,
            uploadedByUserId: att.uploadedByUserId,
          },
          customers
        );
        indexed++;
      }
      await db
        .update(fileExplorerBackfillCheckpoint)
        .set({
          cursorKind: "delegation",
          cursorId: batch[batch.length - 1]!.id,
          stats: { ...stats, indexed, remapped },
          updatedAt: new Date(),
        })
        .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId));
      return { phase: "index", indexed, remapped };
    }

    // conversation
    const batch = await fetchNextConversationBatch(orgId, cursorId);
    if (batch.length === 0) {
      const conn = await getActiveStorageConnection(orgId);
      const nextPhase = conn?.provider === "google_drive" && conn.enabled ? "drive_remap" : "done";
      await db
        .update(fileExplorerBackfillCheckpoint)
        .set({
          phase: nextPhase,
          cursorKind: null,
          cursorId: null,
          stats: { ...stats, indexed, remapped },
          updatedAt: new Date(),
        })
        .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId));
      return { phase: nextPhase, indexed, remapped };
    }
    // Only files of messages the owner's staff may read belong in its explorer.
    const ownerVisible = new Map<string, Set<string>>();
    for (const taskId of new Set(batch.map((a) => a.taskId))) {
      ownerVisible.set(taskId, await ownerStaffVisibleMessageIds(db, taskId, batch.filter((a) => a.taskId === taskId).map((a) => a.messageId!)));
    }
    for (const att of batch) {
      if (!ownerVisible.get(att.taskId)?.has(att.messageId!)) continue;
      const customers = await customerIdsForTask(att.taskId);
      await upsertExplorerEntriesForAttachment(
        {
          orgId: att.orgId,
          workspaceId: att.workspaceId,
          boardId: att.boardId,
          taskId: att.taskId,
          attachmentKind: att.kind,
          attachmentId: att.id,
          fileName: att.fileName,
          contentType: att.contentType,
          sizeBytes: att.sizeBytes,
          storageProvider: att.storageProvider,
          externalUrl: att.externalUrl,
          uploadedAt: att.uploadedAt,
          uploadedByUserId: att.uploadedByUserId,
        },
        customers
      );
      indexed++;
    }
    await db
      .update(fileExplorerBackfillCheckpoint)
      .set({
        cursorKind: "conversation",
        cursorId: batch[batch.length - 1]!.id,
        stats: { ...stats, indexed, remapped },
        updatedAt: new Date(),
      })
      .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId));
    return { phase: "index", indexed, remapped };
  }

  if (cp.phase === "drive_remap") {
    const conn = await getActiveStorageConnection(orgId);
    if (!conn || conn.provider !== "google_drive") {
      await db
        .update(fileExplorerBackfillCheckpoint)
        .set({ phase: "done", updatedAt: new Date() })
        .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId));
      return { phase: "done", indexed, remapped };
    }

    const cursorId = cp.cursorId;
    const entries = await db
      .select()
      .from(fileExplorerEntries)
      .where(
        and(
          eq(fileExplorerEntries.orgId, orgId),
          eq(fileExplorerEntries.storageProvider, "google_drive"),
          eq(fileExplorerEntries.isCanonical, true),
          ...(cursorId ? [gt(fileExplorerEntries.id, cursorId)] : [])
        )
      )
      .orderBy(fileExplorerEntries.id)
      .limit(REMAP_BATCH);

    if (entries.length === 0) {
      await db
        .update(fileExplorerBackfillCheckpoint)
        .set({ phase: "done", cursorId: null, updatedAt: new Date() })
        .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId));
      return { phase: "done", indexed, remapped };
    }

    const token = await getFreshAccessToken(conn);
    for (const entry of entries) {
      try {
        let externalFileId: string | null = null;
        if (entry.attachmentKind === "description") {
          const [att] = await db
            .select({ externalFileId: taskDescriptionAttachment.externalFileId })
            .from(taskDescriptionAttachment)
            .where(eq(taskDescriptionAttachment.id, entry.attachmentId))
            .limit(1);
          externalFileId = att?.externalFileId ?? null;
        } else {
          const [att] = await db
            .select({ externalFileId: taskDelegationAttachment.externalFileId })
            .from(taskDelegationAttachment)
            .where(eq(taskDelegationAttachment.id, entry.attachmentId))
            .limit(1);
          externalFileId = att?.externalFileId ?? null;
        }
        if (!externalFileId) continue;

        const folder = await resolveCustomerFyFolder(conn, {
          customerId: entry.customerId,
          fyKey: entry.fyKey,
        });
        let oldParent: string | null = null;
        try {
          const meta = await driveGetMeta(token, externalFileId);
          oldParent = meta.parents?.[0] ?? null;
          if (oldParent === folder.externalFolderId) {
            remapped++;
            continue;
          }
        } catch {
          oldParent = null;
        }
        await driveMoveFile(token, externalFileId, folder.externalFolderId, oldParent, {
          taskpilotCustomerId: entry.customerId,
          taskpilotFyKey: entry.fyKey,
        });
        await db
          .update(fileExplorerEntries)
          .set({
            driveParentFolderId: folder.externalFolderId,
            availability: "available",
            updatedAt: new Date(),
          })
          .where(eq(fileExplorerEntries.id, entry.id));

        // Enqueue shortcuts for sibling customers
        const siblings = await db
          .select({ customerId: fileExplorerEntries.customerId })
          .from(fileExplorerEntries)
          .where(
            and(
              eq(fileExplorerEntries.orgId, orgId),
              eq(fileExplorerEntries.attachmentKind, entry.attachmentKind),
              eq(fileExplorerEntries.attachmentId, entry.attachmentId)
            )
          );
        const customerIds = siblings.map((s) => s.customerId);
        const canonical = pickCanonicalCustomerId(customerIds) ?? entry.customerId;
        await enqueueFileExplorerOp({
          orgId,
          op: "drive_ensure_shortcuts",
          payload: {
            attachmentKind: entry.attachmentKind,
            attachmentId: entry.attachmentId,
            taskId: entry.taskId,
            canonicalCustomerId: canonical,
            customerIds,
            fyKey: entry.fyKey,
            fileName: entry.fileName,
          },
        });
        remapped++;
      } catch (e) {
        console.error("[file-explorer backfill remap]", entry.id, e);
      }
    }

    await db
      .update(fileExplorerBackfillCheckpoint)
      .set({
        cursorId: entries[entries.length - 1]!.id,
        stats: { ...stats, indexed, remapped },
        updatedAt: new Date(),
      })
      .where(eq(fileExplorerBackfillCheckpoint.orgId, orgId));
    return { phase: "drive_remap", indexed, remapped };
  }

  return { phase: cp.phase, indexed, remapped };
}

/** Advance every org that is not done (or has no checkpoint yet — skip until started). */
export async function advanceAllBackfills(maxOrgs = 10): Promise<number> {
  const rows = await db
    .select()
    .from(fileExplorerBackfillCheckpoint)
    .where(sql`${fileExplorerBackfillCheckpoint.phase} <> 'done'`)
    .limit(maxOrgs);
  for (const row of rows) {
    await advanceBackfillForOrg(row.orgId);
  }
  return rows.length;
}

