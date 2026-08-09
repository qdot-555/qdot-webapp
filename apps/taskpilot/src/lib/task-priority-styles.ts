/** Shared priority visuals for board cards and task sheet. */

export const PRIORITY_DOT: Record<string, string> = {
  low: "bg-muted-foreground/50",
  medium: "bg-muted-foreground/40",
  high: "bg-amber-600/80 dark:bg-amber-500/70",
  urgent: "bg-destructive/80",
};

export const PRIORITY_PILL: Record<string, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-muted text-muted-foreground",
  high: "bg-amber-500/12 text-amber-900 dark:text-amber-200",
  urgent: "bg-destructive/10 text-destructive",
};

export const PRIORITY_LABELS: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export function priorityKey(priority?: string | null): string {
  return priority && priority in PRIORITY_PILL ? priority : "medium";
}

/** Compact cards hide Medium/default so the board stays quiet. */
export function showPriorityOnCard(priority?: string | null): boolean {
  if (!priority) return false;
  const key = priorityKey(priority);
  return key === "low" || key === "high" || key === "urgent";
}
