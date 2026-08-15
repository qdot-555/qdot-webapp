import {
  completedAtForTransition,
  isBacklogColumnKind,
  isDoneColumnKind,
  pickDefaultBacklogColumn,
  pickDefaultDoneColumn,
} from "@/lib/tasks/completion";

export const LAST_COLUMN_DELETE_ERROR =
  "Cannot delete the last column. Add another column first.";

export const LAST_DONE_COLUMN_DELETE_ERROR =
  "This board needs a Done column so tasks can be completed.";

export const LAST_TODO_COLUMN_DELETE_ERROR =
  "This board needs a To Do column so new tasks have a place to start.";

export type DeletableColumn = {
  id: string;
  columnKind: string;
  position: number;
};

export type ColumnDeleteDecision =
  | { ok: false; error: string; status: 400 | 404 }
  | { ok: true; rehomeColumnId: string; deletedKind: string; rehomeKind: string };

export function evaluateColumnDelete(
  columns: DeletableColumn[],
  columnId: string
): ColumnDeleteDecision {
  const ordered = [...columns].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const deleting = ordered.find((c) => c.id === columnId);
  if (!deleting) {
    return { ok: false, error: "Column not found", status: 404 };
  }

  if (ordered.length <= 1) {
    return { ok: false, error: LAST_COLUMN_DELETE_ERROR, status: 400 };
  }

  const remaining = ordered.filter((c) => c.id !== columnId);
  const remainingDone = remaining.filter((c) => isDoneColumnKind(c.columnKind));
  const remainingTodo = remaining.filter((c) => isBacklogColumnKind(c.columnKind));

  if (isDoneColumnKind(deleting.columnKind) && remainingDone.length === 0) {
    return { ok: false, error: LAST_DONE_COLUMN_DELETE_ERROR, status: 400 };
  }
  if (isBacklogColumnKind(deleting.columnKind) && remainingTodo.length === 0) {
    return { ok: false, error: LAST_TODO_COLUMN_DELETE_ERROR, status: 400 };
  }

  const rehome = isDoneColumnKind(deleting.columnKind)
    ? pickDefaultDoneColumn(remaining)
    : isBacklogColumnKind(deleting.columnKind)
      ? pickDefaultBacklogColumn(remaining)
      : remaining[0];

  if (!rehome) {
    return { ok: false, error: LAST_COLUMN_DELETE_ERROR, status: 400 };
  }

  return {
    ok: true,
    rehomeColumnId: rehome.id,
    deletedKind: deleting.columnKind,
    rehomeKind: rehome.columnKind,
  };
}

export function completedAtAfterColumnDelete(args: {
  taskCompletedAt: Date | string | null | undefined;
  fromKind: string;
  toKind: string;
  now?: Date;
}): Date | null {
  return completedAtForTransition(args.fromKind, args.toKind, args.taskCompletedAt, args.now);
}
