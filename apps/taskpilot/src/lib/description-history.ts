/**
 * Description history rows are written only from authenticated API routes (same pattern as
 * task delegation). No extra RLS policies are required when the app uses server-side Drizzle
 * with session checks like other task routes.
 */
import { db } from "@/data/store";
import { taskDescriptionAttachment, taskDescriptionHistory } from "@/db/schema";

type DbExecutor = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type DescriptionAttachmentRowInput = {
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

/**
 * Inserts description history and attachment rows inside an existing transaction.
 */
export async function insertDescriptionHistoryWithAttachments(
  tx: DbExecutor,
  params: {
    taskId: string;
    editedByUserId: string;
    previousText: string | null;
    nextText: string | null;
    attachments: DescriptionAttachmentRowInput[];
  }
): Promise<{ historyId: string; attachmentIds: string[] }> {
  const { taskId, editedByUserId, previousText, nextText, attachments } = params;

  const [row] = await tx
    .insert(taskDescriptionHistory)
    .values({
      taskId,
      editedByUserId,
      previousText: previousText ?? null,
      nextText: nextText ?? null,
    })
    .returning({ id: taskDescriptionHistory.id });

  const historyId = row.id;
  const attachmentIds: string[] = [];

  for (const att of attachments) {
    const [inserted] = await tx
      .insert(taskDescriptionAttachment)
      .values({
        descriptionHistoryId: historyId,
        storagePath: att.storagePath,
        storageProvider: att.storageProvider ?? "supabase",
        storageConnectionId: att.storageConnectionId ?? null,
        externalFileId: att.externalFileId ?? null,
        externalUrl: att.externalUrl ?? null,
        checksum: att.checksum ?? null,
        fileName: att.fileName,
        contentType: att.contentType,
        sizeBytes: att.sizeBytes,
        uploadedByUserId: editedByUserId,
      })
      .returning({ id: taskDescriptionAttachment.id });
    if (inserted?.id) attachmentIds.push(inserted.id);
  }

  return { historyId, attachmentIds };
}
