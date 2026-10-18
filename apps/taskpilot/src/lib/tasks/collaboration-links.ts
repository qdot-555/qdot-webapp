/** Neutral board label a collaborator sees instead of another organization's board name. */
export const DELEGATED_BOARD_LABEL = "Delegated tasks";

/** Where a collaboration neighbour's view lives, in the viewer's own workspace context. */
export function collaborationPartnerHref(orgId: string): string {
  return `/collaborations/${orgId}`;
}

/**
 * Where a task opens: the caller's own board for its own tasks; the delegated task view for a
 * task that lives on another organization's board.
 */
export function collaborationTaskHref(task: { id: string; boardId: string; ownBoard: boolean }): string {
  return task.ownBoard
    ? `/board/${task.boardId}?task=${encodeURIComponent(task.id)}`
    : `/tasks/${encodeURIComponent(task.id)}`;
}
