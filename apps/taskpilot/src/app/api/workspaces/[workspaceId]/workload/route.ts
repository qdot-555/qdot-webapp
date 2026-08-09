import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import * as Sentry from "@sentry/nextjs";
import { canViewAllTasks, getServerUser, validateWorkspaceAccess } from "@/lib/auth";
import { API_ERRORS, HTTP_STATUS } from "@/lib/constants";
import { handleApiError } from "@/lib/api-error";
import { fetchWorkloadForWorkspace } from "@/lib/workload/server";
import { WORKLOAD_SCHEMA_VERSION } from "@/lib/workload/types";
import type { WorkloadErrorResponse, WorkloadSuccessResponse } from "@/lib/workload/types";

type RouteContext = { params: Promise<{ workspaceId: string }> };

const QuerySchema = z.object({
  boardId: z.string().uuid().optional(),
  assigneeUserId: z.string().uuid().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  includeZeroTaskMembers: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  includeCompleted: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  rangePreset: z.enum(["7d", "14d", "30d", "90d"]).optional(),
  granularity: z.enum(["day", "week"]).optional(),
});

/**
 * GET /api/workspaces/[workspaceId]/workload
 * Aggregated assignee workload for boards in the workspace (UTC due buckets).
 */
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
    priority: req.nextUrl.searchParams.get("priority") ?? undefined,
    includeZeroTaskMembers: req.nextUrl.searchParams.get("includeZeroTaskMembers") ?? undefined,
    includeCompleted: req.nextUrl.searchParams.get("includeCompleted") ?? undefined,
    rangePreset: req.nextUrl.searchParams.get("rangePreset") ?? undefined,
    granularity: req.nextUrl.searchParams.get("granularity") ?? undefined,
  });
  if (!parseParams.success) {
    const body: WorkloadErrorResponse = {
      ok: false,
      error: parseParams.error.issues[0]?.message ?? "Invalid query",
      code: "INVALID_QUERY",
    };
    return NextResponse.json(body, { status: HTTP_STATUS.BAD_REQUEST });
  }

  const {
    boardId,
    assigneeUserId,
    priority,
    includeZeroTaskMembers,
    includeCompleted,
    rangePreset,
    granularity,
  } = parseParams.data;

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
    const { assignees, summary, urgencyBreakdown, priorityBreakdown, trendSeries, capacity, drilldownPreview, time, meta } =
      await fetchWorkloadForWorkspace({
      workspace,
      viewerUserId: user.id,
      filters: {
        boardId: boardId ?? null,
        assigneeUserId: assigneeUserId ?? null,
        priority: priority ?? null,
        includeZeroTaskMembers: includeZeroTaskMembers ?? false,
        includeCompleted: includeCompleted ?? false,
        rangePreset: rangePreset ?? "30d",
        granularity: granularity ?? "day",
      },
      now: new Date(),
    });

    const durationMs = Date.now() - started;
    console.warn(
      JSON.stringify({
        feature: "workload",
        route: "GET /api/workspaces/[workspaceId]/workload",
        workspaceId,
        durationMs,
        rowCount: assignees.length,
        userId: user.id,
      })
    );

    const selfScoped = !canViewAllTasks(workspace.role);
    const payload: WorkloadSuccessResponse = {
      ok: true,
      schemaVersion: WORKLOAD_SCHEMA_VERSION,
      meta: {
        timezoneMode: "utc",
        asOf: meta.asOf,
        startOfTodayUtc: meta.startOfTodayUtc,
        windowEndUtc: meta.windowEndUtc,
        workspaceId,
        selfScoped,
        filters: {
          boardId: boardId ?? null,
          assigneeUserId: selfScoped ? user.id : (assigneeUserId ?? null),
          priority: priority ?? null,
          includeZeroTaskMembers: includeZeroTaskMembers ?? false,
          includeCompleted: includeCompleted ?? false,
          rangePreset: rangePreset ?? "30d",
          granularity: granularity ?? "day",
        },
      },
      summary,
      urgencyBreakdown,
      priorityBreakdown,
      assignees,
      trendSeries,
      capacity,
      drilldownPreview,
      time,
    };

    return NextResponse.json(payload);
  } catch (e) {
    Sentry.captureException(e, { tags: { feature: "workload" } });
    return handleApiError(e, API_ERRORS.WORKLOAD_LOAD);
  }
}
