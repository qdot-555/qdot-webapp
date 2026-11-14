import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/data/store";
import { taskDelegations, tasks } from "@/db/schema";
import { getUserContext } from "@/lib/auth";
import {
  collaborationErrorStatus,
  continueCollaboration,
  setWaitingNote,
  startCollaboration,
} from "@/lib/tasks/collaboration-service";
import { resolveCollaboratingOrg } from "@/lib/tasks/collaboration-queries";
import { handOver, listHandOverSources } from "@/lib/tasks/collaboration-handover";
import { notifyIncomingDelegation } from "@/lib/tasks/delegation-notify";

const ParamsSchema = z.object({ taskId: z.string().uuid(), delegationId: z.string().uuid() });

const ColumnSchema = z.object({
  name: z.string().min(1).max(80),
  columnKind: z.enum(["backlog", "active", "done"]),
});

// Accept, decline and stop go through the delegation routes (they handle both models).
const ActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("waiting_note"), note: z.string().max(2000).nullable() }),
  z.object({
    action: z.literal("hand_over"),
    fromDelegationId: z.string().uuid(),
    note: z.string().max(20000).nullable().optional(),
    attachmentIds: z.array(z.string().uuid()).max(20).default([]),
  }),
  z.object({
    action: z.literal("continue"),
    targetOrgId: z.string().uuid(),
    columns: z.array(ColumnSchema).min(1).max(30).optional(),
    onHold: z.boolean().optional(),
    waitingNote: z.string().max(2000).optional().nullable(),
  }),
]);

/**
 * GET /api/tasks/[taskId]/collaborations/[delegationId]
 * What can be handed over to this collaboration: the files of this organization's other
 * collaborations from the same task that the caller can read.
 */
export async function GET(_req: NextRequest, context: { params: Promise<{ taskId: string; delegationId: string }> }) {
  try {
    const { taskId, delegationId } = ParamsSchema.parse(await context.params);
    const ctx = await getUserContext();
    if (!ctx) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const r = await listHandOverSources(db, { parentTaskId: taskId, toDelegationId: delegationId, actorUserId: ctx.id });
    if (!r.ok) return NextResponse.json({ ok: false, code: r.code, error: r.error }, { status: collaborationErrorStatus(r.code) });
    return NextResponse.json({ ok: true, sources: r.data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("GET /api/tasks/[taskId]/collaborations/[delegationId] error:", err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

/**
 * POST /api/tasks/[taskId]/collaborations/[delegationId]
 * Delegating side's actions on one collaboration started from this task: start one on hold,
 * change its waiting note, or continue a stopped one as a new collaboration.
 */
export async function POST(req: NextRequest, context: { params: Promise<{ taskId: string; delegationId: string }> }) {
  try {
    const { taskId, delegationId } = ParamsSchema.parse(await context.params);
    const ctx = await getUserContext();
    if (!ctx) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const body = ActionSchema.parse(await req.json());

    // The collaboration must hang off this task.
    const [edge] = await db
      .select({ id: taskDelegations.id })
      .from(taskDelegations)
      .innerJoin(tasks, eq(tasks.id, taskDelegations.taskId))
      .where(and(eq(taskDelegations.id, delegationId), eq(tasks.parentTaskId, taskId)))
      .limit(1);
    if (!edge) return NextResponse.json({ ok: false, error: "Collaboration not found" }, { status: 404 });

    if (body.action === "start") {
      const r = await startCollaboration(db, { delegationId, actorUserId: ctx.id });
      if (!r.ok) return NextResponse.json({ ok: false, code: r.code, error: r.error }, { status: collaborationErrorStatus(r.code) });
      await notifyIncomingDelegation(db, { taskId: r.data.taskId, delegation: r.data });
      return NextResponse.json({ ok: true, delegation: r.data });
    }

    if (body.action === "hand_over") {
      const r = await handOver(db, {
        parentTaskId: taskId,
        toDelegationId: delegationId,
        fromDelegationId: body.fromDelegationId,
        actorUserId: ctx.id,
        note: body.note ?? null,
        attachmentIds: body.attachmentIds,
      });
      if (!r.ok) return NextResponse.json({ ok: false, code: r.code, error: r.error }, { status: collaborationErrorStatus(r.code) });
      return NextResponse.json({ ok: true, ...r.data }, { status: 201 });
    }

    if (body.action === "waiting_note") {
      const r = await setWaitingNote(db, { delegationId, actorUserId: ctx.id, note: body.note });
      if (!r.ok) return NextResponse.json({ ok: false, code: r.code, error: r.error }, { status: collaborationErrorStatus(r.code) });
      return NextResponse.json({ ok: true, delegation: r.data });
    }

    const actingOrgId = await resolveCollaboratingOrg(db, {
      taskId,
      userId: ctx.id,
      activeOrgId: ctx.activeWorkspace?.orgId ?? null,
    });
    if (!actingOrgId) {
      return NextResponse.json({ ok: false, code: "NOT_AUTHORIZED", error: "Only an owner or admin can continue this collaboration" }, { status: 403 });
    }
    const r = await continueCollaboration(db, {
      stoppedDelegationId: delegationId,
      actorUserId: ctx.id,
      actingOrgId,
      targetOrgId: body.targetOrgId,
      columns: body.columns,
      onHold: body.onHold,
      waitingNote: body.waitingNote,
    });
    if (!r.ok) return NextResponse.json({ ok: false, code: r.code, error: r.error }, { status: collaborationErrorStatus(r.code) });
    if (r.data.delegation.status === "pending") {
      await notifyIncomingDelegation(db, { taskId: r.data.subtaskId, delegation: r.data.delegation });
    }
    return NextResponse.json({ ok: true, ...r.data }, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("POST /api/tasks/[taskId]/collaborations/[delegationId] error:", err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}
