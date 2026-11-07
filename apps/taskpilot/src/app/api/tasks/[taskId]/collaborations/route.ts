import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/data/store";
import { boards, columns, tasks } from "@/db/schema";
import { getUserContext } from "@/lib/auth";
import {
  COLLABORATE_INFO_TEXT,
  collaborationErrorStatus,
  createCollaboration,
} from "@/lib/tasks/collaboration-service";
import {
  listCollaborationCandidates,
  listCollaborations,
  resolveCollaboratingOrg,
  resolveCollaborationRole,
  suggestOriginalDone,
} from "@/lib/tasks/collaboration-queries";
import { notifyIncomingDelegation } from "@/lib/tasks/delegation-notify";

const ParamsSchema = z.object({ taskId: z.string().uuid() });

const ColumnSchema = z.object({
  name: z.string().min(1).max(80),
  columnKind: z.enum(["backlog", "active", "done"]),
});

const CreateSchema = z.object({
  targetOrgId: z.string().uuid(),
  columns: z.array(ColumnSchema).min(1).max(30).optional(),
  onHold: z.boolean().optional(),
  waitingNote: z.string().max(2000).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

/**
 * GET /api/tasks/[taskId]/collaborations
 * The collaborations the caller's organization started from this task (its chips), and, for an
 * owner or admin who may collaborate from it, the partners and default columns for the dialog.
 */
export async function GET(_req: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const { taskId } = ParamsSchema.parse(await context.params);
    const ctx = await getUserContext();
    if (!ctx) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const role = await resolveCollaborationRole(db, {
      taskId,
      userId: ctx.id,
      activeOrgId: ctx.activeWorkspace?.orgId ?? null,
    });
    if (!role) {
      return NextResponse.json({ ok: true, canCollaborate: false, collaborations: [], candidateOrgs: [], defaultColumns: [] });
    }
    const actingOrgId = role.orgId;

    const [task] = await db
      .select({ boardId: tasks.boardId, columnId: tasks.columnId })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);
    const [collaborations, candidateOrgs, defaultColumns] = await Promise.all([
      listCollaborations(db, { taskId, viewerOrgId: actingOrgId }),
      role.canStartNew ? listCollaborationCandidates(db, { taskId, actingOrgId }) : Promise.resolve([]),
      task
        ? db
            .select({ id: columns.id, name: columns.name, columnKind: columns.columnKind })
            .from(columns)
            .where(eq(columns.boardId, task.boardId))
            .orderBy(asc(columns.position))
        : Promise.resolve([]),
    ]);

    const doneColumn = defaultColumns.find((c) => c.columnKind === "done") ?? null;
    const doneSuggestion = suggestOriginalDone(collaborations, {
      columnKind: defaultColumns.find((c) => c.id === task?.columnId)?.columnKind ?? null,
      doneColumn,
    });

    return NextResponse.json({
      ok: true,
      // A stopped task: its own collaborations are still managed here, no new ones start from it.
      canCollaborate: role.canStartNew,
      canManage: true,
      stoppedTask: !role.canStartNew,
      actingOrgId,
      collaborations,
      candidateOrgs,
      // Partners with a board already: a new collaboration joins it and uses its columns.
      partnersWithBoard: await partnersWithBoard(actingOrgId, candidateOrgs.map((o) => o.id)),
      defaultColumns: defaultColumns.map(({ name, columnKind }) => ({ name, columnKind })),
      doneSuggestion,
      infoText: COLLABORATE_INFO_TEXT,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("GET /api/tasks/[taskId]/collaborations error:", err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

/**
 * POST /api/tasks/[taskId]/collaborations
 * Starts a collaboration from this task: creates its subtask and board, and tells the partner
 * unless it is put on hold.
 */
export async function POST(req: NextRequest, context: { params: Promise<{ taskId: string }> }) {
  try {
    const { taskId } = ParamsSchema.parse(await context.params);
    const ctx = await getUserContext();
    if (!ctx) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const body = CreateSchema.parse(await req.json());

    const actingOrgId = await resolveCollaboratingOrg(db, {
      taskId,
      userId: ctx.id,
      activeOrgId: ctx.activeWorkspace?.orgId ?? null,
    });
    if (!actingOrgId) {
      return NextResponse.json(
        { ok: false, code: "NOT_AUTHORIZED", error: "Only an owner or admin can start a collaboration on this task" },
        { status: 403 }
      );
    }

    const result = await createCollaboration(db, {
      parentTaskId: taskId,
      actorUserId: ctx.id,
      actingOrgId,
      targetOrgId: body.targetOrgId,
      columns: body.columns,
      onHold: body.onHold,
      waitingNote: body.waitingNote,
      notes: body.notes,
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, error: result.error },
        { status: collaborationErrorStatus(result.code) }
      );
    }
    if (result.data.delegation.status === "pending") {
      await notifyIncomingDelegation(db, { taskId: result.data.subtaskId, delegation: result.data.delegation });
    }
    return NextResponse.json({ ok: true, ...result.data }, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: err.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    console.error("POST /api/tasks/[taskId]/collaborations error:", err);
    return NextResponse.json({ ok: false, error: "Internal server error" }, { status: 500 });
  }
}

async function partnersWithBoard(ownerOrgId: string, partnerOrgIds: string[]) {
  if (partnerOrgIds.length === 0) return [];
  const rows = await db
    .select({ partnerOrgId: boards.collaborationPartnerOrgId })
    .from(boards)
    .where(and(eq(boards.kind, "collaboration"), eq(boards.orgId, ownerOrgId), inArray(boards.collaborationPartnerOrgId, partnerOrgIds)));
  return rows.map((r) => r.partnerOrgId).filter((id): id is string => Boolean(id));
}
