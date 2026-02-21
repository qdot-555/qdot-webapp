import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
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

  const firstBoard = await db
    .select({ id: boards.id })
    .from(boards)
    .where(eq(boards.workspaceId, ctx.activeWorkspace.id))
    .orderBy(asc(boards.createdAt))
    .limit(1)
    .then((rows) => rows[0]);

  if (firstBoard) {
    redirect(`/board/${firstBoard.id}`);
  }

  return <BoardEmptyState />;
}
