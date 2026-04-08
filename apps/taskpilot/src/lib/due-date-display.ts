/**
 * Due date display helpers for board cards — local calendar day, consistent with TaskCard legacy behavior.
 */

const MS_PER_DAY = 86_400_000;

/**
 * Positive N when the due local calendar day is strictly before today; otherwise null.
 */
export function getOverdueCalendarDays(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const due = new Date(iso);
  const today = new Date();
  due.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  if (due >= today) return null;
  return Math.max(1, Math.round((today.getTime() - due.getTime()) / MS_PER_DAY));
}

export type DueDateOnCard = {
  /** Short due date only (e.g. "Mar 14") — keep visually separate from overdue count */
  dateShort: string;
  overdueDays: number | null;
  /** For aria-label / tooltips */
  ariaLabel: string;
};

/**
 * Short due date + optional overdue count; render separately on the card to avoid number confusion.
 */
export function formatDueDateOnCard(iso: string | null | undefined): DueDateOnCard | null {
  if (!iso) return null;
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  const overdueDays = getOverdueCalendarDays(iso);
  const dateShort = d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: d.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
  });
  const longDate = d.toLocaleDateString(undefined, { dateStyle: "long" });
  if (overdueDays === null) {
    return {
      dateShort,
      overdueDays: null,
      ariaLabel: `Due ${longDate}`,
    };
  }
  const suffix = overdueDays === 1 ? "1 day overdue" : `${overdueDays} days overdue`;
  return {
    dateShort,
    overdueDays,
    ariaLabel: `Due ${longDate}, ${suffix}`,
  };
}
