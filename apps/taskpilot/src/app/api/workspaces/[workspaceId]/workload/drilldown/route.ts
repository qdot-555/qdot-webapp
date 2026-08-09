import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import * as Sentry from "@sentry/nextjs";
import { canViewAllTasks, getServerUser, validateWorkspaceAccess } from "@/lib/auth";
import { API_ERRORS, HTTP_STATUS } from "@/lib/constants";
import { handleApiError } from "@/lib/api-error";
import { fetchWorkloadDrilldown } from "@/lib/workload/server";
import { WORKLOAD_SCHEMA_VERSION } from "@/lib/workload/types";
import type { WorkloadDrilldownResponse, WorkloadErrorResponse } from "@/lib/workload/types";

type RouteContext = { params: Promise<{ workspaceId: string }> };

const QuerySchema = z.object({
  boardId: z.string().uuid().optional(),
  assigneeUserId: z.union([z.string().uuid(), z.literal("unassigned")]),
  bucket: z.enum(["allOpen", "overdue", "dueWithin7Days", "dueLater", "noDueDate", "completed"]),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  includeCompleted: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});

export async function GET(req: NextRequest, context: RouteContext) {
  const started = Date.now();
  const user = await getServerUser();
  if (!user) {
    const body: WorkloadErrorResponse = { ok: false, error: "Unauthorized", code: "UNAUTHORIZED" };
    return NextResponse.json(body, { status: HTTP_STATUS.UNAUTHORIZED });
  }

  const { workspaceId } = await context.params;
  const parseParams = QuerySchema.safeParse({
    boardId: req.nextUrl.searchParams.get("boardId") ?? undefined,
    assigneeUserId: req.nextUrl.searchParams.get("assigneeUserId") ?? undefined,
    bucket: req.nextUrl.searchParams.get("bucket") ?? undefined,
    priority: req.nextUrl.searchParams.get("priority") ?? undefined,
    includeCompleted: req.nextUrl.searchParams.get("includeCompleted") ?? undefined,
  });
  if (!parseParams.success) {
    const body: WorkloadErrorResponse = {
      ok: false,
      error: parseParams.error.issues[0]?.message ?? "Invalid query",
      code: "INVALID_QUERY",
    };
    return NextResponse.json(body, { status: HTTP_STATUS.BAD_REQUEST });
  }

  const workspace = await validateWorkspaceAccess(user.id, workspaceId);
  if (!workspace) {
    const body: WorkloadErrorResponse = {
      ok: false,
      error: "Workspace not found or access denied",
      code: "WORKSPACE_NOT_FOUND",
    };
    return NextResponse.json(body, { status: HTTP_STATUS.NOT_FOUND });
  }

  try {
    const canSeeAll = canViewAllTasks(workspace.role);
    const requestedAssignee =
      parseParams.data.assigneeUserId === "unassigned" ? null : parseParams.data.assigneeUserId;

    // Restricted roles may only drill into their own assigned tasks.
    if (!canSeeAll) {
      if (requestedAssignee === null || requestedAssignee !== user.id) {
        const body: WorkloadErrorResponse = {
          ok: false,
          error: "You can only view your own assigned tasks",
          code: "UNAUTHORIZED",
        };
        return NextResponse.json(body, { status: HTTP_STATUS.FORBIDDEN });
      }
    }

    const assigneeUserId = requestedAssignee;
    const { assignee, tasks } = await fetchWorkloadDrilldown({
      workspace,
      filters: {
        boardId: parseParams.data.boardId ?? null,
        priority: parseParams.data.priority ?? null,
        includeCompleted: parseParams.data.includeCompleted ?? false,
      },
      assigneeUserId,
      bucket: parseParams.data.bucket,
      now: new Date(),
    });

    console.warn(
      JSON.stringify({
        feature: "workload",
        route: "GET /api/workspaces/[workspaceId]/workload/drilldown",
        workspaceId,
        bucket: parseParams.data.bucket,
        assigneeUserId,
        durationMs: Date.now() - started,
        rowCount: tasks.length,
        userId: user.id,
      })
    );

    const payload: WorkloadDrilldownResponse = {
      ok: true,
      schemaVersion: WORKLOAD_SCHEMA_VERSION,
      meta: {
        workspaceId,
        boardId: parseParams.data.boardId ?? null,
        assigneeUserId,
        bucket: parseParams.data.bucket,
        includeCompleted: parseParams.data.includeCompleted ?? false,
        priority: parseParams.data.priority ?? null,
      },
      assignee,
      tasks,
    };

    return NextResponse.json(payload);
  } catch (error) {
    Sentry.captureException(error, { tags: { feature: "workload", surface: "drilldown" } });
    return handleApiError(error, API_ERRORS.WORKLOAD_LOAD);
  }
}
