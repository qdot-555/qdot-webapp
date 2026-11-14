/**
 * What a task's card says about the collaborations its viewer's organization started from it:
 * how many are running, and the one state that most needs attention.
 */
export type CollaborationCardSummary = {
  running: number;
  waiting: number;
  invited: number;
  onHold: number;
  active: number;
  /** Running and in a done column. */
  done: number;
};

export type CollaborationRow = { status: string; waitingNote: string | null; columnKind: string | null };

/** Counts for one task's collaborations (null when none is running). */
export function summarizeCollaborations(rows: readonly CollaborationRow[]): CollaborationCardSummary | null {
  const running = rows.filter((r) => r.status === "on_hold" || r.status === "pending" || r.status === "active");
  if (running.length === 0) return null;
  return {
    running: running.length,
    waiting: running.filter((r) => Boolean(r.waitingNote)).length,
    invited: running.filter((r) => r.status === "pending").length,
    onHold: running.filter((r) => r.status === "on_hold").length,
    active: running.filter((r) => r.status === "active").length,
    done: running.filter((r) => r.status === "active" && r.columnKind === "done").length,
  };
}

/** The card's words: the most urgent state first ("1 waiting", "invited", "on hold", "all done"). */
export function collaborationCardLabel(s: CollaborationCardSummary): { state: string | null; title: string } {
  const state = s.waiting
    ? `${s.waiting} waiting`
    : s.invited
      ? s.invited === s.running
        ? "invited"
        : `${s.invited} invited`
      : s.onHold
        ? "on hold"
        : s.done === s.running
          ? "all done"
          : null;
  const parts = [
    s.active && `${s.active} active`,
    s.invited && `${s.invited} invited`,
    s.onHold && `${s.onHold} on hold`,
    s.waiting && `${s.waiting} waiting`,
    s.done && `${s.done} done`,
  ].filter(Boolean);
  return { state, title: `${s.running} ${s.running === 1 ? "collaboration" : "collaborations"}: ${parts.join(", ")}` };
}
