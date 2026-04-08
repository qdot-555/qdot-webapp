import { db } from "@/data/store";
import { taskDelegationAttachment, taskDelegationHistory } from "@/db/schema";

export type RecordDelegationExtras = {
  reason?: string | null;
  relatedChanges?: Record<string, unknown> | null;
};

type DbExecutor = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type DelegationAttachmentRowInput = {
  storagePath: string;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
};

export async function recordDelegation(
  taskId: string,
  fromAssigneeUserId: string | null,
  toAssigneeUserId: string | null,
  delegatedByUserId: string,
  extras?: RecordDelegationExtras | null
) {
  if (fromAssigneeUserId === toAssigneeUserId) return;

  const reason =
    extras?.reason != null && String(extras.reason).trim().length > 0 ? String(extras.reason).trim() : null;

  await db.insert(taskDelegationHistory).values({
    taskId,
    fromAssigneeUserId: fromAssigneeUserId ?? null,
    toAssigneeUserId: toAssigneeUserId ?? null,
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
    fromAssigneeUserId: string | null;
    toAssigneeUserId: string | null;
    delegatedByUserId: string;
    reason: string | null;
    relatedChanges: Record<string, unknown> | null;
    attachments: DelegationAttachmentRowInput[];
  }
): Promise<string> {
  const { taskId, fromAssigneeUserId, toAssigneeUserId, delegatedByUserId, reason, relatedChanges, attachments } =
    params;

  const reasonStored =
    reason != null && String(reason).trim().length > 0 ? String(reason).trim() : null;

  const [row] = await tx
    .insert(taskDelegationHistory)
    .values({
      taskId,
      fromAssigneeUserId: fromAssigneeUserId ?? null,
      toAssigneeUserId: toAssigneeUserId ?? null,
      delegatedByUserId,
      reason: reasonStored,
      relatedChanges,
    })
    .returning({ id: taskDelegationHistory.id });

  const historyId = row.id;

  for (const att of attachments) {
    await tx.insert(taskDelegationAttachment).values({
      delegationHistoryId: historyId,
      storagePath: att.storagePath,
      fileName: att.fileName,
      contentType: att.contentType,
      sizeBytes: att.sizeBytes,
      uploadedByUserId: delegatedByUserId,
    });
  }

  return historyId;
}
