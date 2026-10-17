import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, tasks, taskCollaborators, taskAssignees } from "@/db/schema";
import { asc, eq, and, sql } from "drizzle-orm";
import BoardEmptyState from "./BoardEmptyState";

/**
 * Board index page - redirects to the first available board in the workspace.
 * Shows a "Create Board" empty state when no boards exist.
 */
export default async function BoardIndexPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");

  if (!ctx.activeWorkspace) {
    redirect("/dashboard");
  }

  const isCollaborator = ctx.activeWorkspace.role === "collaborator";
  const whereClause = isCollaborator
    ? and(
        eq(boards.workspaceId, ctx.activeWorkspace.id),
        sql`exists (
          select 1 from ${tasks} t
          where t.board_id = ${boards.id}
            and (
              exists (select 1 from ${taskCollaborators} tc where tc.task_id = t.id and tc.user_id = ${ctx.id}::uuid)
              or exists (select 1 from ${taskAssignees} ta where ta.task_id = t.id and ta.user_id = ${ctx.id}::uuid)
            )
        )`
      )
    : eq(boards.workspaceId, ctx.activeWorkspace.id);

  const firstBoard = await db
    .select({ id: boards.id })
    .from(boards)
    .where(whereClause)
    .orderBy(asc(boards.createdAt))
    .limit(1)
    .then((rows) => rows[0]);

  if (firstBoard) {
    redirect(`/board/${firstBoard.id}`);
  }

  return <BoardEmptyState />;
}
