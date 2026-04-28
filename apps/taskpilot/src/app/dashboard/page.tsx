import Link from "next/link";
import { BarChart3, FileBarChart } from "lucide-react";
import { getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { APP_ROUTES } from "@/lib/app-routes";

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

      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-stretch">
        <Link
          href={APP_ROUTES.WORKLOAD}
          className="flex flex-1 min-w-[240px] max-w-md flex-col gap-2 rounded-lg border bg-card p-4 shadow-sm transition-colors hover:bg-muted/50"
        >
          <span className="flex items-center gap-2 font-medium">
            <BarChart3 className="h-5 w-5 text-primary" aria-hidden />
            Team workload
          </span>
          <span className="text-sm text-muted-foreground">
            See assignee load, overdue tasks, and unassigned work in this workspace.
          </span>
          <span className="text-sm font-medium text-primary">Open workload →</span>
        </Link>
        {ctx?.activeWorkspace?.orgId && ["owner", "admin"].includes(ctx.activeWorkspace.role) && (
          <Link
            href={APP_ROUTES.REPORTS}
            className="flex flex-1 min-w-[240px] max-w-md flex-col gap-2 rounded-lg border bg-card p-4 shadow-sm transition-colors hover:bg-muted/50"
          >
            <span className="flex items-center gap-2 font-medium">
              <FileBarChart className="h-5 w-5 text-primary" aria-hidden />
              Reports
            </span>
            <span className="text-sm text-muted-foreground">
              Generate organization-wide reports across tasks, worklogs, productivity, audit, customers, and members.
            </span>
            <span className="text-sm font-medium text-primary">Open reports →</span>
          </Link>
        )}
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
