import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { boards, columns, tasks } from "@/db/schema";
import { eq, asc } from "drizzle-orm";
import BoardClient from "./BoardClient";

export default async function BoardPage(context: { readonly params: Promise<{ readonly boardId: string }> }) {
  const devBypass = process.env.DEV_MODE === "true" || !process.env.DATABASE_URL;
  if (!devBypass) {
    const user = await getServerUser();
    if (!user) redirect("/login");
  }

  const { boardId } = await context.params;

  if (devBypass) {
    const demoColumns = [
      { id: "todo", name: "To Do", position: 0 },
      { id: "inprogress", name: "In Progress", position: 1 },
      { id: "done", name: "Done", position: 2 },
    ];
    const demoTasks = [
      { id: "t1", title: "Set up project", description: "Initialize repo and tooling", columnId: "todo", position: 0 },
      { id: "t2", title: "Design login UI", description: "Branding + tabs", columnId: "inprogress", position: 0 },
      { id: "t3", title: "Polish board", description: "UX tweaks", columnId: "done", position: 0 },
    ];
    return (
      <main className="p-4 sm:p-6 space-y-4">
        <BoardClient
          boardName={"Demo Board"}
          boardId={boardId}
          boardOrgId={"dev-org"}
          columns={demoColumns}
          tasks={demoTasks}
        />
      </main>
    );
  }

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

