import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { taskWorklogs } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { getTaskRelationshipContext } from "@/lib/tasks/task-access";
import { isDelegateContext } from "@/lib/tasks/collaboration-display";
import { historyEntryInScope, loadAssignmentHistoryScope } from "@/lib/tasks/assignment-history-scope";
import {
  assertCanWrite,
  getTaskAccessContext,
  getTaskTimeSummary,
  listTaskWorklogs,
  syncTaskRemainingEstimateFromWorklogs,
} from "@/lib/worklog/server";
import { resolveTimeScope } from "@/lib/worklog/collaboration-time";

const ParamsSchema = z.object({
  taskId: z.string().uuid(),
});

const WorklogBody = z
  .object({
    startedAt: z.string().refine((value) => !Number.isNaN(new Date(value).getTime()), "Invalid start time"),
    minutesSpent: z.number().int().min(1).max(60 * 24 * 31),
    description: z.string().max(4000).optional().nullable(),
  })
  .strict();

type RouteContext = { params: Promise<{ taskId: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = ParamsSchema.parse(await context.params);
    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }

    // A collaboration task: each organization sees only its own hours.
    const scope = await resolveTimeScope(taskId, user.id, access);
    if (scope === null) return NextResponse.json({ ok: true, summary: null, worklogs: [] });
    if (scope.kind === "collaboration") {
      const [summary, worklogs] = await Promise.all([getTaskTimeSummary(taskId, scope.orgId), listTaskWorklogs(taskId, scope.orgId)]);
      return NextResponse.json({ ok: true, summary, worklogs });
    }

    const [summary, worklogs] = await Promise.all([getTaskTimeSummary(taskId), listTaskWorklogs(taskId)]);
    // A collaborator org does not receive another org's time: only entries its own people wrote,
    // and no time summary (which totals the owner org's effort).
    const relCtx = access.task.orgId ? await getTaskRelationshipContext(db, taskId, user.id) : null;
    if (isDelegateContext(relCtx)) {
      const scope = await loadAssignmentHistoryScope(db, { taskId, taskOrgId: access.task.orgId, userId: user.id });
      const own = worklogs.filter((w) => scope && historyEntryInScope(scope, w.authorUserId));
      return NextResponse.json({ ok: true, summary: null, worklogs: own });
    }
    return NextResponse.json({ ok: true, summary, worklogs });
  } catch (error) {
    return handleApiError(error, "An unexpected error occurred", 400);
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = ParamsSchema.parse(await context.params);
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

    await db.insert(taskWorklogs).values({
      taskId,
      // On a collaboration task the hours are the logging organization's own.
      orgId: timeOrgId ?? access.task.orgId ?? null,
      workspaceId: access.task.workspaceId ?? null,
      authorUserId: user.id,
      startedAt: new Date(parsed.startedAt),
      minutesSpent: parsed.minutesSpent,
      description: parsed.description?.trim() ? parsed.description.trim() : null,
    });

    const summary = (await syncTaskRemainingEstimateFromWorklogs(taskId, timeOrgId)) ?? (await getTaskTimeSummary(taskId, timeOrgId));
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    return handleApiError(error, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
