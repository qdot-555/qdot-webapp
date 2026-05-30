/** Shared priority visuals for board cards and task sheet. */

export const PRIORITY_DOT: Record<string, string> = {
  low: "bg-emerald-500",
  medium: "bg-amber-500",
  high: "bg-orange-500",
  urgent: "bg-red-500",
};

export const PRIORITY_PILL: Record<string, string> = {
  low: "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
  medium: "bg-amber-500/12 text-amber-900 dark:text-amber-300",
  high: "bg-orange-500/12 text-orange-900 dark:text-orange-300",
  urgent: "bg-red-500/12 text-red-800 dark:text-red-300",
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
