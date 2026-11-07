/**
 * Which collaboration partner the current page belongs to, for the workspace dropdown: while a
 * partner's screen, board or task is open, the dropdown shows that partner instead of the
 * active workspace. Pure, so it can run on the client from the server-checked partner list.
 *
 * Only immediate partners are ever named (the list comes from /api/collaborations). On a
 * delegated board the board's owner may be an organization further up the chain; the board is
 * matched to the partner that delegated its tasks to the caller, never to its owner. When one
 * board holds tasks from more than one partner and the open task does not settle it, the
 * result is neutral (no organization named).
 */

export type ContextPartner = {
  id: string;
  name: string;
  /** Optional so a list cached from an older server (without these fields) never throws. */
  incomingTaskIds?: readonly string[];
  incomingBoardIds?: readonly string[];
  /** The caller's own partnership board with this partner. */
  outgoingBoardIds?: readonly string[];
};

export type CollaborationContext =
  | { kind: "none" }
  | { kind: "partner"; partner: { id: string; name: string } }
  | { kind: "neutral" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NONE: CollaborationContext = { kind: "none" };

const one = (matches: ContextPartner[]): CollaborationContext | null =>
  matches.length === 1 ? { kind: "partner", partner: { id: matches[0].id, name: matches[0].name } } : null;

export function resolveCollaborationContext(
  pathname: string | null | undefined,
  taskId: string | null | undefined,
  partners: readonly ContextPartner[]
): CollaborationContext {
  const parts = (pathname ?? "").split("/").filter(Boolean);
  const task = taskId && UUID.test(taskId) ? taskId : null;
  const byTask = (id: string) => partners.filter((p) => (p.incomingTaskIds ?? []).includes(id));

  // /collaborations/board/:boardId[?task=]: the delegated board.
  if (parts[0] === "collaborations" && parts[1] === "board" && parts[2]) {
    if (task) {
      const fromTask = one(byTask(task));
      if (fromTask) return fromTask;
    }
    return (
      one(partners.filter((p) => (p.incomingBoardIds ?? []).includes(parts[2]))) ??
      // The caller's own board shared with one partner: that partnership.
      one(partners.filter((p) => (p.outgoingBoardIds ?? []).includes(parts[2]))) ?? { kind: "neutral" }
    );
  }

  // /collaborations/:orgId: one partner's screen.
  if (parts[0] === "collaborations" && parts[1] && UUID.test(parts[1]) && parts.length === 2) {
    const partner = partners.find((p) => p.id === parts[1]);
    return partner ? { kind: "partner", partner: { id: partner.id, name: partner.name } } : NONE;
  }

  // /tasks/:taskId: the full-window task — only a task delegated to the caller switches.
  if (parts[0] === "tasks" && parts[1] && UUID.test(parts[1]) && parts.length === 2) {
    return one(byTask(parts[1])) ?? NONE;
  }

  return NONE;
}

/** Pages on which the partner list is needed to name the dropdown. */
export function mayBeCollaborationPage(pathname: string | null | undefined): boolean {
  return /^\/collaborations\/.+/.test(pathname ?? "") || /^\/tasks\/[^/]+$/.test(pathname ?? "");
}
