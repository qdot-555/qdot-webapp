import { db } from "@/data/store";
import { taskDelegationAttachment, taskDelegationHistory } from "@/db/schema";
import { assigneeSetsEqual } from "@/lib/tasks/assignees";

export type RecordDelegationExtras = {
  reason?: string | null;
  relatedChanges?: Record<string, unknown> | null;
};

type DbExecutor = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type DelegationAttachmentRowInput = {
  storagePath: string | null;
  storageProvider?: string;
  storageConnectionId?: string | null;
  externalFileId?: string | null;
  externalUrl?: string | null;
  checksum?: string | null;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
};

export async function recordDelegation(
  taskId: string,
  fromAssigneeUserIds: string[],
  toAssigneeUserIds: string[],
  delegatedByUserId: string,
  extras?: RecordDelegationExtras | null
) {
  if (assigneeSetsEqual(fromAssigneeUserIds, toAssigneeUserIds)) return;

  const reason =
    extras?.reason != null && String(extras.reason).trim().length > 0
      ? String(extras.reason).trim()
      : null;

  await db.insert(taskDelegationHistory).values({
    taskId,
    fromAssigneeUserIds,
    toAssigneeUserIds,
    delegatedByUserId,
    reason,
    relatedChanges: extras?.relatedChanges ?? null,
  });
}

/**
 * Inserts delegation history and attachment rows inside an existing transaction.
 */
export async function insertDelegationHistoryWithAttachments(
  tx: DbExecutor,
  params: {
    taskId: string;
    fromAssigneeUserIds: string[];
    toAssigneeUserIds: string[];
    delegatedByUserId: string;
    reason: string | null;
    relatedChanges: Record<string, unknown> | null;
    attachments: DelegationAttachmentRowInput[];
  }
): Promise<{ historyId: string; attachmentIds: string[] }> {
  const {
    taskId,
    fromAssigneeUserIds,
    toAssigneeUserIds,
    delegatedByUserId,
    reason,
    relatedChanges,
    attachments,
  } = params;

  const reasonStored =
    reason != null && String(reason).trim().length > 0 ? String(reason).trim() : null;

  const [row] = await tx
    .insert(taskDelegationHistory)
    .values({
      taskId,
      fromAssigneeUserIds,
      toAssigneeUserIds,
      delegatedByUserId,
      reason: reasonStored,
      relatedChanges,
    })
    .returning({ id: taskDelegationHistory.id });

  const historyId = row.id;
  const attachmentIds: string[] = [];

  for (const att of attachments) {
    const [inserted] = await tx
      .insert(taskDelegationAttachment)
      .values({
        delegationHistoryId: historyId,
        storagePath: att.storagePath,
        storageProvider: att.storageProvider ?? "supabase",
        storageConnectionId: att.storageConnectionId ?? null,
        externalFileId: att.externalFileId ?? null,
        externalUrl: att.externalUrl ?? null,
        checksum: att.checksum ?? null,
        fileName: att.fileName,
        contentType: att.contentType,
        sizeBytes: att.sizeBytes,
        uploadedByUserId: delegatedByUserId,
      })
      .returning({ id: taskDelegationAttachment.id });
    if (inserted?.id) attachmentIds.push(inserted.id);
  }

  return { historyId, attachmentIds };
}
