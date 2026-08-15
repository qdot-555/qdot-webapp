export const DONE_COLUMN_KIND = "done";
export const BACKLOG_COLUMN_KIND = "backlog";

export function isDoneColumnKind(kind: string | undefined | null): boolean {
  return kind === DONE_COLUMN_KIND;
}

export function isBacklogColumnKind(kind: string | undefined | null): boolean {
  return kind === BACKLOG_COLUMN_KIND;
}

/**
 * Completion timestamp when a task changes column kind.
 * Clone uses completedAtForColumnKind instead (always resets).
 */
export function completedAtForTransition(
  fromKind: string | undefined | null,
  toKind: string | undefined | null,
  existingCompletedAt: Date | string | null | undefined,
  now: Date = new Date()
): Date | null {
  const fromDone = isDoneColumnKind(fromKind);
  const toDone = isDoneColumnKind(toKind);

  if (toDone) {
    return coerceCompletedAt(existingCompletedAt) ?? now;
  }

  if (fromDone) return null;

  return coerceCompletedAt(existingCompletedAt);
}

function coerceCompletedAt(existing: Date | string | null | undefined): Date | null {
  if (existing instanceof Date) return existing;
  if (typeof existing === "string" && existing.length > 0) return new Date(existing);
  return null;
}

export type ColumnKindRow = {
  id: string;
  columnKind: string;
  position: number;
};

/** Lowest-position column of a kind, or null. */
function pickLowestKindColumn<T extends ColumnKindRow>(
  columns: T[],
  kind: string
): T | null {
  const match = columns.filter((c) => c.columnKind === kind);
  if (match.length === 0) return null;
  return [...match].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))[0] ?? null;
}

/** Lowest-position done column, or null. */
export function pickDefaultDoneColumn<T extends ColumnKindRow>(columns: T[]): T | null {
  return pickLowestKindColumn(columns, DONE_COLUMN_KIND);
}

/** Lowest-position To Do / backlog column, or null. */
export function pickDefaultBacklogColumn<T extends ColumnKindRow>(columns: T[]): T | null {
  return pickLowestKindColumn(columns, BACKLOG_COLUMN_KIND);
}
