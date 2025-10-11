import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, tasks } from "@/db/schema";
import { eq, asc } from "drizzle-orm";
import BoardClient from "./BoardClient";

export default async function BoardPage(context: { readonly params: Promise<{ readonly boardId: string }> }) {
  const devBypass = process.env.DEV_MODE === "true";
  if (!devBypass) {
    const user = await getServerUser();
    if (!user) redirect("/login");
  }

  const { boardId } = await context.params;

  const boardRow = (await db
    .select({ id: boards.id, name: boards.name, orgId: boards.orgId })
    .from(boards)
    .where(eq(boards.id, boardId))
    .limit(1))[0];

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
    <main className="p-4 sm:p-6 space-y-4">
      <BoardClient
        boardName={boardRow?.name ?? "Board"}
        boardId={boardId}
        boardOrgId={boardRow?.orgId ?? ""}
        columns={cols}
        tasks={taskRows}
      />
    </main>
  );
}

