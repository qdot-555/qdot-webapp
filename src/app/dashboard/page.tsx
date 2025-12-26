import Link from "next/link";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { asc } from "drizzle-orm";

export default async function DashboardPage() {
  // Fetch first board
  const firstBoard = await db
    .select({ id: boards.id, name: boards.name })
    .from(boards)
    .orderBy(asc(boards.createdAt))
    .limit(1)
    .then((rows) => rows[0]);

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
          <span className="text-muted-foreground">No boards yet</span>
        )}
      </div>
    </div>
  );
}
