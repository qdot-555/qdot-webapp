import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, tasks } from "@/db/schema";
import { eq, asc, and } from "drizzle-orm";
import BoardClient from "./BoardClient";

export default async function BoardPage(context: { readonly params: Promise<{ readonly boardId: string }> }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");

  if (!ctx.activeWorkspace) {
    redirect("/dashboard");
  }

  const { boardId } = await context.params;

  const boardRow = (await db
    .select({ id: boards.id, name: boards.name, orgId: boards.orgId, workspaceId: boards.workspaceId })
    .from(boards)
    .where(and(eq(boards.id, boardId), eq(boards.workspaceId, ctx.activeWorkspace.id)))
    .limit(1))[0];

  if (!boardRow) {
    redirect("/board");
  }

  const cols = await db
    .select({ id: columns.id, name: columns.name, position: columns.position })
    .from(columns)
    .where(eq(columns.boardId, boardId))
    .orderBy(asc(columns.position));

  const taskRows = await db
    .select({ id: tasks.id, title: tasks.title, description: tasks.description, columnId: tasks.columnId, position: tasks.position })
    .from(tasks)
    .where(eq(tasks.boardId, boardId))
    .orderBy(asc(tasks.position));

  return (
    <BoardClient
      boardName={boardRow.name}
      boardId={boardId}
      boardOrgId={boardRow.orgId ?? ""}
      boardWorkspaceId={ctx.activeWorkspace.id}
      columns={cols}
      tasks={taskRows}
    />
  );
}
