import { NextRequest, NextResponse } from "next/server";
import { db } from "@/data/store";
import { tasks, boards, columns, taskCollaborators, profiles, memberships } from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { canManageCollaborators } from "@/lib/auth/roles";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

/**
 * GET /api/organizations/[orgId]/tasks
 * Returns tasks in the organization with their board/column info and current collaborator.
 */
export async function GET(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  try {
    const callerMembership = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, orgId),
          eq(memberships.userId, user.id),
          eq(memberships.status, "active")
        )
      )
      .limit(1);

    if (!callerMembership[0]) {
      return NextResponse.json(
        { ok: false, error: "Organization not found or access denied" },
        { status: 404 }
      );
    }

    if (!canManageCollaborators(callerMembership[0].role)) {
      return NextResponse.json(
        { ok: false, error: "You do not have permission to view tasks" },
        { status: 403 }
      );
    }

    // Fetch tasks for this organization
    const taskRows = await db
      .select({
        id: tasks.id,
        title: tasks.title,
        priority: tasks.priority,
        completedAt: tasks.completedAt,
        boardId: tasks.boardId,
        boardName: boards.name,
        columnId: tasks.columnId,
        columnName: columns.name,
      })
      .from(tasks)
      .innerJoin(boards, eq(boards.id, tasks.boardId))
      .innerJoin(columns, eq(columns.id, tasks.columnId))
      .where(eq(tasks.orgId, orgId))
      .orderBy(desc(tasks.createdAt))
      .limit(300);

    // Fetch assigned collaborators on any task in this org
    const collabRows = await db
      .select({
        taskId: taskCollaborators.taskId,
        userId: taskCollaborators.userId,
        displayName: profiles.displayName,
        email: profiles.email,
      })
      .from(taskCollaborators)
      .innerJoin(profiles, eq(profiles.userId, taskCollaborators.userId))
      .innerJoin(tasks, eq(tasks.id, taskCollaborators.taskId))
      .where(eq(tasks.orgId, orgId));

    const collaboratorMap = new Map<string, { userId: string; displayName: string }>();
    for (const row of collabRows) {
      collaboratorMap.set(row.taskId, {
        userId: row.userId,
        displayName: row.displayName || row.email.split("@")[0],
      });
    }

    return NextResponse.json({
      ok: true,
      tasks: taskRows.map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        completedAt: t.completedAt ? t.completedAt.toISOString() : null,
        boardName: t.boardName,
        columnName: t.columnName,
        currentCollaborator: collaboratorMap.get(t.id) ?? null,
      })),
    });
  } catch (error) {
    console.error("Error fetching org tasks:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to fetch tasks" },
      { status: 500 }
    );
  }
}
