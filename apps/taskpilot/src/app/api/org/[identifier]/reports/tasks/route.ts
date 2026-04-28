import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, validateOrgAdminAccess } from "@/lib/auth";
import { API_ERRORS, HTTP_STATUS } from "@/lib/constants";
import { handleApiError } from "@/lib/api-error";
import { REPORTS_SCHEMA_VERSION, type ReportErrorResponse, type ReportSuccessResponse, type TasksReportData } from "@/lib/reports/types";
import { fetchTasksReport } from "@/lib/reports/server/tasks";

type RouteContext = { params: Promise<{ identifier: string }> };
const QuerySchema = z.object({
  workspaceId: z.string().uuid().optional(),
  boardId: z.string().uuid().optional(),
  assigneeUserId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  rangePreset: z.enum(["7d", "30d", "90d", "365d", "custom"]).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  granularity: z.enum(["day", "week"]).optional(),
  status: z.enum(["open", "completed", "all"]).optional(),
});

export async function GET(req: NextRequest, context: RouteContext) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized", code: "UNAUTHORIZED" } as ReportErrorResponse, { status: HTTP_STATUS.UNAUTHORIZED });
  const { identifier } = await context.params;
  const org = await validateOrgAdminAccess(user.id, identifier);
  if (!org) return NextResponse.json({ ok: false, error: "Forbidden", code: "ORG_ADMIN_REQUIRED" } as ReportErrorResponse, { status: HTTP_STATUS.FORBIDDEN });
  const parsed = QuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams.entries()));
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid query", code: "INVALID_QUERY" } as ReportErrorResponse, { status: HTTP_STATUS.BAD_REQUEST });
  try {
    const { data, meta } = await fetchTasksReport({
      orgId: identifier,
      now: new Date(),
      filters: {
        workspaceId: parsed.data.workspaceId ?? null,
        boardId: parsed.data.boardId ?? null,
        assigneeUserId: parsed.data.assigneeUserId ?? null,
        authorUserId: null,
        customerId: parsed.data.customerId ?? null,
        priority: parsed.data.priority ?? null,
        rangePreset: parsed.data.rangePreset ?? "30d",
        from: parsed.data.from ?? null,
        to: parsed.data.to ?? null,
        granularity: parsed.data.granularity ?? "day",
        status: parsed.data.status ?? "all",
      },
    });
    const payload: ReportSuccessResponse<TasksReportData> = {
      ok: true,
      schemaVersion: REPORTS_SCHEMA_VERSION,
      meta: { orgId: identifier, asOf: new Date().toISOString(), rangeStart: meta.rangeStart, rangeEnd: meta.rangeEnd, granularity: parsed.data.granularity ?? "day", filters: parsed.data },
      data,
    };
    return NextResponse.json(payload);
  } catch (e) {
    return handleApiError(e, API_ERRORS.REPORTS_LOAD);
  }
}
