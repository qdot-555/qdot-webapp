import { NextResponse } from "next/server";
import { db } from "@/data/store";
import { tasks, boards, customers, workspaces, taskCustomers } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { portalCustomerForUser } from "@/lib/customers/portal";

/**
 * GET /api/portal/boards
 * List boards that contain tasks for the current user (as customer).
 * No workspace membership required - uses customers.userId.
 */
export async function GET() {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const myCustomers = await db
      .select({ id: customers.id })
      .from(customers)
      .where(portalCustomerForUser(user.id));

    if (myCustomers.length === 0) {
      return NextResponse.json({
        ok: true,
        boards: [],
        groupedByWorkspace: [],
      });
    }

    const customerIds = myCustomers.map((c) => c.id);

    const boardIdsRows = await db
      .selectDistinct({ boardId: tasks.boardId })
      .from(tasks)
      .innerJoin(taskCustomers, eq(taskCustomers.taskId, tasks.id))
      .where(inArray(taskCustomers.customerId, customerIds));

    const distinctBoardIds = [...new Set(boardIdsRows.map((b) => b.boardId))];

    if (distinctBoardIds.length === 0) {
      return NextResponse.json({
        ok: true,
        boards: [],
        groupedByWorkspace: [],
      });
    }

    const boardRows = await db
      .select({
        id: boards.id,
        name: boards.name,
        workspaceId: boards.workspaceId,
      })
      .from(boards)
      .where(inArray(boards.id, distinctBoardIds));

    const workspaceIds = [...new Set(boardRows.map((b) => b.workspaceId).filter(Boolean))] as string[];
    const workspaceNames: Record<string, string> = {};
    if (workspaceIds.length > 0) {
      const wsRows = await db
        .select({ id: workspaces.id, name: workspaces.name })
        .from(workspaces)
        .where(inArray(workspaces.id, workspaceIds));
      for (const w of wsRows) {
        workspaceNames[w.id] = w.name;
      }
    }

    const groupedByWorkspace: Record<string, { id: string; name: string }[]> = {};
    for (const b of boardRows) {
      const wsId = b.workspaceId ?? "unknown";
      if (!groupedByWorkspace[wsId]) groupedByWorkspace[wsId] = [];
      groupedByWorkspace[wsId].push({ id: b.id, name: b.name });
    }

    return NextResponse.json({
      ok: true,
      boards: boardRows.map((b) => ({
        id: b.id,
        name: b.name,
        workspaceId: b.workspaceId,
        workspaceName: b.workspaceId ? workspaceNames[b.workspaceId] : null,
      })),
      groupedByWorkspace: Object.entries(groupedByWorkspace).map(([wsId, boardsList]) => ({
        workspaceId: wsId,
        workspaceName: workspaceNames[wsId] ?? "Unknown",
        boards: boardsList,
      })),
    });
  } catch (e) {
    console.error("[Portal] GET boards error:", e);
    return handleApiError(e, "An unexpected error occurred");
  }
}
import { handleApiError } from "@/lib/api-error";
