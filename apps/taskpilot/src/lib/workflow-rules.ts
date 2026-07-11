/**
 * Pure workflow transition evaluation shared by client UI and DnD.
 * Server DB checks remain authoritative via isTransitionAllowed.
 */

export type TransitionEdge = {
  fromColumnId: string;
  toColumnId: string;
};

export type TransitionDenial = {
  code: "WORKFLOW_NOT_ALLOWED";
  fromColumnId: string;
  toColumnId: string;
};

export type TransitionResult =
  | { allowed: true }
  | { allowed: false; denial: TransitionDenial };

/**
 * Evaluate whether a column-to-column move is allowed.
 * - Same column: always allowed
 * - Empty edges (no workflow configured): all moves allowed
 * - Otherwise: only exact (from, to) edges are allowed
 */
export function evaluateColumnTransition(
  fromColumnId: string,
  toColumnId: string,
  edges: TransitionEdge[]
): TransitionResult {
  if (fromColumnId === toColumnId) {
    return { allowed: true };
  }

  if (edges.length === 0) {
    return { allowed: true };
  }

  const allowed = edges.some(
    (e) => e.fromColumnId === fromColumnId && e.toColumnId === toColumnId
  );

  if (allowed) {
    return { allowed: true };
  }

  return {
    allowed: false,
    denial: {
      code: "WORKFLOW_NOT_ALLOWED",
      fromColumnId,
      toColumnId,
    },
  };
}

/**
 * Format a denial into user-facing copy for tooltips / helpers.
 */
export function formatTransitionDenial(
  denial: TransitionDenial,
  columnNameById: Map<string, string>
): string {
  const fromName = columnNameById.get(denial.fromColumnId) ?? "current status";
  const toName = columnNameById.get(denial.toColumnId) ?? "target status";

  switch (denial.code) {
    case "WORKFLOW_NOT_ALLOWED":
      return `Workflow does not allow moving from ${fromName} to ${toName}.`;
    default: {
      const _exhaustive: never = denial.code;
      return _exhaustive;
    }
  }
}
