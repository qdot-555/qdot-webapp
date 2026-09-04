import { z } from "zod";
import { pickDefaultBacklogColumn, type ColumnKindRow } from "@/lib/tasks/completion";

export const RelocateBodySchema = z.object({
  targetBoardId: z.string().uuid(),
  toColumnId: z.string().uuid().optional(),
});

export const RELOCATE_ERRORS = {
  unauthorized: { status: 401 as const, error: "Unauthorized" },
  forbidden: { status: 403 as const, error: "Insufficient permissions" },
  notFound: { status: 404 as const, error: "Not found" },
  sameBoard: { status: 400 as const, error: "Task is already on this board" },
  otherWorkspace: { status: 400 as const, error: "Cannot move a task to a board in another workspace" },
  noTodo: {
    status: 400 as const,
    error: "The target board needs a To Do column so incoming tasks have a place to start.",
  },
  columnNotOnTarget: { status: 400 as const, error: "Column does not belong to the target board" },
};

export const TASK_PATCH_BOARD_ID_ERROR =
  "Use POST /api/tasks/{taskId}/relocate to move a task to another board";

export function taskPatchRejectsBoardId(body: { boardId?: unknown }): boolean {
  return body.boardId !== undefined;
}

export type RelocateDeny = { ok: false; status: 400 | 403 | 404; error: string };
export type RelocateAllow = { ok: true; toColumnId: string };

export function evaluateRelocate(args: {
  sourceBoardId: string;
  targetBoardId: string;
  sourceWorkspaceId: string | null;
  targetWorkspaceId: string | null;
  canWriteSource: boolean;
  canWriteTarget: boolean;
  targetExists: boolean;
  targetColumns: ColumnKindRow[];
  toColumnId?: string;
}): RelocateAllow | RelocateDeny {
  if (!args.targetExists) {
    return { ok: false, ...RELOCATE_ERRORS.notFound };
  }
  if (!args.canWriteSource || !args.canWriteTarget) {
    return { ok: false, ...RELOCATE_ERRORS.forbidden };
  }
  if (args.sourceBoardId === args.targetBoardId) {
    return { ok: false, ...RELOCATE_ERRORS.sameBoard };
  }
  if (
    !args.sourceWorkspaceId ||
    !args.targetWorkspaceId ||
    args.sourceWorkspaceId !== args.targetWorkspaceId
  ) {
    return { ok: false, ...RELOCATE_ERRORS.otherWorkspace };
  }

  if (args.toColumnId) {
    const col = args.targetColumns.find((c) => c.id === args.toColumnId);
    if (!col) {
      return { ok: false, ...RELOCATE_ERRORS.columnNotOnTarget };
    }
    return { ok: true, toColumnId: col.id };
  }

  const todo = pickDefaultBacklogColumn(args.targetColumns);
  if (!todo) {
    return { ok: false, ...RELOCATE_ERRORS.noTodo };
  }
  return { ok: true, toColumnId: todo.id };
}

/** Relocate never evaluates target board column_transitions. */
export function relocateSkipsTargetWorkflow(): true {
  return true;
}

/** Undo is the same relocate API back onto the original board. */
export function undoRelocateUsesSameApi(): true {
  return true;
}

export function lockBoardIdsInOrder(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}
