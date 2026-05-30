import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, validateOrgAdminAccess } from "@/lib/auth";
import { API_ERRORS, HTTP_STATUS } from "@/lib/constants";
import { handleApiError } from "@/lib/api-error";
import { REPORTS_SCHEMA_VERSION, type AuditReportData, type ReportErrorResponse, type ReportSuccessResponse } from "@/lib/reports/types";
import { fetchAuditReport } from "@/lib/reports/server/audit";

type RouteContext = { params: Promise<{ identifier: string }> };
const QuerySchema = z.object({
  workspaceId: z.string().uuid().optional(),
  assigneeUserId: z.string().uuid().optional(),
  entityType: z.string().optional(),
  action: z.string().optional(),
  rangePreset: z.enum(["7d", "30d", "90d", "365d", "custom"]).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  page: z.coerce.number().min(1).optional(),
  pageSize: z.coerce.number().min(1).max(200).optional(),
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
    const { data, meta } = await fetchAuditReport({
      orgId: identifier,
      now: new Date(),
      filters: {
        workspaceId: parsed.data.workspaceId ?? null,
        boardId: null,
        assigneeUserId: parsed.data.assigneeUserId ?? null,
        authorUserId: null,
        customerId: null,
        priority: null,
        rangePreset: parsed.data.rangePreset ?? "30d",
        from: parsed.data.from ?? null,
        to: parsed.data.to ?? null,
        granularity: "day",
        entityType: parsed.data.entityType ?? null,
        action: parsed.data.action ?? null,
        page: parsed.data.page ?? 1,
        pageSize: parsed.data.pageSize ?? 50,
      },
    });
    const payload: ReportSuccessResponse<AuditReportData> = {
      ok: true,
      schemaVersion: REPORTS_SCHEMA_VERSION,
      meta: { orgId: identifier, asOf: new Date().toISOString(), rangeStart: meta.rangeStart, rangeEnd: meta.rangeEnd, granularity: "day", filters: parsed.data },
      data,
    };
    return NextResponse.json(payload);
  } catch (e) {
    return handleApiError(e, API_ERRORS.REPORTS_LOAD);
  }
}
