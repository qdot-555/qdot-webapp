import { db } from "@/data/store";
import { taskCommentHistory } from "@/db/schema";

type DbExecutor = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type CommentHistoryAction = "created" | "edited" | "deleted";

export async function insertCommentHistory(
  tx: DbExecutor,
  params: {
    taskId: string;
    commentId: string | null;
    editedByUserId: string;
    action: CommentHistoryAction;
    previousBody: string | null;
    nextBody: string | null;
  }
): Promise<string> {
  const [row] = await tx
    .insert(taskCommentHistory)
    .values({
      taskId: params.taskId,
      commentId: params.commentId,
      editedByUserId: params.editedByUserId,
      action: params.action,
      previousBody: params.previousBody,
      nextBody: params.nextBody,
    })
    .returning({ id: taskCommentHistory.id });

  return row.id;
}
