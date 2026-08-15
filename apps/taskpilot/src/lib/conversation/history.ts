import { db } from "@/data/store";
import { taskConversationMessageHistory } from "@/db/schema";

type DbExecutor = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type ConversationHistoryAction = "created" | "edited" | "deleted";

export async function insertConversationHistory(
  tx: DbExecutor,
  params: {
    taskId: string;
    messageId: string | null;
    editedByUserId: string;
    action: ConversationHistoryAction;
    previousBody: string | null;
    nextBody: string | null;
  }
): Promise<string> {
  const [row] = await tx
    .insert(taskConversationMessageHistory)
    .values({
      taskId: params.taskId,
      messageId: params.messageId,
      editedByUserId: params.editedByUserId,
      action: params.action,
      previousBody: params.previousBody,
      nextBody: params.nextBody,
    })
    .returning({ id: taskConversationMessageHistory.id });

  return row.id;
}
