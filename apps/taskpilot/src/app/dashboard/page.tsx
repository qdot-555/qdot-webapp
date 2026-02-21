import Link from "next/link";
import { getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { asc, eq } from "drizzle-orm";

export default async function DashboardPage() {
  const ctx = await getUserContext();

  let firstBoard: { id: string; name: string } | undefined;

  if (ctx?.activeWorkspace) {
    firstBoard = await db
      .select({ id: boards.id, name: boards.name })
      .from(boards)
      .where(eq(boards.workspaceId, ctx.activeWorkspace.id))
      .orderBy(asc(boards.createdAt))
      .limit(1)
      .then((rows) => rows[0]);
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Dashboard</h1>
      </div>
      <div>
        {firstBoard ? (
          <Link href={`/board/${firstBoard.id}`} className="underline">
            Open &quot;{firstBoard.name}&quot; board
          </Link>
        ) : (
          <Link href="/board" className="text-primary underline">
            Create your first board
          </Link>
        )}
      </div>
    </div>
  );
}
