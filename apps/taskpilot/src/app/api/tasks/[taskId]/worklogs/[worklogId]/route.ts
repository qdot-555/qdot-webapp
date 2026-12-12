import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { taskWorklogs } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import {
  assertCanWrite,
  getTaskAccessContext,
  getTaskTimeSummary,
  getTaskWorklogContext,
  syncTaskRemainingEstimateFromWorklogs,
} from "@/lib/worklog/server";
import { resolveTimeScope } from "@/lib/worklog/collaboration-time";

const ParamsSchema = z.object({
  taskId: z.string().uuid(),
  worklogId: z.string().uuid(),
});

const WorklogBody = z
  .object({
    startedAt: z.string().refine((value) => !Number.isNaN(new Date(value).getTime()), "Invalid start time"),
    minutesSpent: z.number().int().min(1).max(60 * 24 * 31),
    description: z.string().max(4000).optional().nullable(),
  })
  .strict();

type RouteContext = { params: Promise<{ taskId: string; worklogId: string }> };

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId, worklogId } = ParamsSchema.parse(await context.params);
    const parsed = WorklogBody.parse(await req.json());
    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }
    const scope = await resolveTimeScope(taskId, user.id, access);
    const canWrite = scope?.kind === "collaboration" ? scope.canWrite : scope !== null && assertCanWrite(access.workspace);
    if (!canWrite) {
      return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
    }
    const timeOrgId = scope?.kind === "collaboration" ? scope.orgId : undefined;

    const worklog = await getTaskWorklogContext(taskId, worklogId);
    // On a collaboration task, only the organization's own hours (the other side's do not exist for it).
    if (!worklog || (timeOrgId && worklog.orgId !== timeOrgId)) {
      return NextResponse.json({ ok: false, error: "Work log not found" }, { status: 404 });
    }

    await db
      .update(taskWorklogs)
      .set({
        startedAt: new Date(parsed.startedAt),
        minutesSpent: parsed.minutesSpent,
        description: parsed.description?.trim() ? parsed.description.trim() : null,
        updatedAt: new Date(),
      })
      .where(eq(taskWorklogs.id, worklogId));

    const summary = (await syncTaskRemainingEstimateFromWorklogs(taskId, timeOrgId)) ?? (await getTaskTimeSummary(taskId, timeOrgId));
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    return handleApiError(error, "An unexpected error occurred", 400);
  }
}

export async function DELETE(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId, worklogId } = ParamsSchema.parse(await context.params);
    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }
    const scope = await resolveTimeScope(taskId, user.id, access);
    const canWrite = scope?.kind === "collaboration" ? scope.canWrite : scope !== null && assertCanWrite(access.workspace);
    if (!canWrite) {
      return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
    }
    const timeOrgId = scope?.kind === "collaboration" ? scope.orgId : undefined;

    const worklog = await getTaskWorklogContext(taskId, worklogId);
    // On a collaboration task, only the organization's own hours (the other side's do not exist for it).
    if (!worklog || (timeOrgId && worklog.orgId !== timeOrgId)) {
      return NextResponse.json({ ok: false, error: "Work log not found" }, { status: 404 });
    }

    await db.delete(taskWorklogs).where(eq(taskWorklogs.id, worklogId));

    const summary = (await syncTaskRemainingEstimateFromWorklogs(taskId, timeOrgId)) ?? (await getTaskTimeSummary(taskId, timeOrgId));
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    return handleApiError(error, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
