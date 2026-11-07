/** Neutral board label a collaborator sees instead of another organization's board name. */
export const DELEGATED_BOARD_LABEL = "Delegated tasks";

/** Where a collaboration neighbour's view lives, in the viewer's own workspace context. */
export function collaborationPartnerHref(orgId: string): string {
  return `/collaborations/${orgId}`;
}

/** A delegated task, opened over the collaborator's projection of the owner's board. */
export function delegatedBoardTaskHref(boardId: string, taskId: string): string {
  return `/collaborations/board/${boardId}?task=${encodeURIComponent(taskId)}`;
}

/**
 * Where a task opens: the caller's own board for its own tasks; the delegated board projection
 * for a task that lives on another organization's board (never a standalone page).
 */
export function collaborationTaskHref(task: { id: string; boardId: string; ownBoard: boolean }): string {
  return task.ownBoard
    ? `/board/${task.boardId}?task=${encodeURIComponent(task.id)}`
    : delegatedBoardTaskHref(task.boardId, task.id);
}

/** The collaboration split view: a task on the left, one of its collaborations on the right. */
export function collaborationSplitHref(taskId: string, collaborationTaskId?: string | null): string {
  const base = `/tasks/${taskId}/split`;
  return collaborationTaskId ? `${base}?with=${encodeURIComponent(collaborationTaskId)}` : base;
}
