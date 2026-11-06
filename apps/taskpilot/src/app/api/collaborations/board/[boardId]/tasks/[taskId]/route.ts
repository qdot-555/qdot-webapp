import { NextRequest, NextResponse } from "next/server";
import { getUserContext } from "@/lib/auth";
import { isOwnBoardMember, loadProjectedTaskPanel } from "@/app/collaborations/board/[boardId]/load-projected-task";

type RouteContext = { params: Promise<{ boardId: string; taskId: string }> };

/**
 * GET /api/collaborations/board/:boardId/tasks/:taskId
 * Read only. The task panel for the collaborator's delegated board, opened from the board without
 * a page navigation. Same checks as the board page: a task delegated to the caller's org and
 * projected on this board; members of the board's own workspace use the real board instead.
 */
export async function GET(_req: NextRequest, context: RouteContext) {
  const ctx = await getUserContext();
  if (!ctx) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  if (!ctx.activeWorkspace) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  const { boardId, taskId } = await context.params;
  if (await isOwnBoardMember(ctx, boardId)) {
    return NextResponse.json({ ok: false, error: "Not found", useBoard: `/board/${boardId}?task=${encodeURIComponent(taskId)}` }, { status: 404 });
  }
  const panel = await loadProjectedTaskPanel(ctx, boardId, taskId);
  if (!panel) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true, panel }, { headers: { "Cache-Control": "no-store" } });
}
