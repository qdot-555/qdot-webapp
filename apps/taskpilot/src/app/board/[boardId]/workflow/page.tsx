import { redirect } from "next/navigation";
import { getUserContext, canManageWorkspace } from "@/lib/auth";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { eq, and } from "drizzle-orm";

/** Legacy URL: board settings now live in a sheet on the board. */
export default async function WorkflowPage(context: {
  readonly params: Promise<{ readonly boardId: string }>;
}) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");

  if (!ctx.activeWorkspace) {
    redirect("/dashboard");
  }

  const { boardId } = await context.params;

  const boardRow = (
    await db
      .select({ id: boards.id })
      .from(boards)
      .where(
        and(
          eq(boards.id, boardId),
          eq(boards.workspaceId, ctx.activeWorkspace!.id)
        )
      )
      .limit(1)
  )[0];

  if (!boardRow) {
    redirect("/board");
  }

  if (!canManageWorkspace(ctx.activeWorkspace!.role)) {
    redirect(`/board/${boardId}`);
  }

  redirect(`/board/${boardId}?settings=move-rules`);
}
