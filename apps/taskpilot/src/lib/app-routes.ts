/**
 * Canonical in-app paths for primary surfaces (avoid hardcoding URLs in multiple configs).
 */

export const APP_ROUTES = {
  /** Team assignee workload (main app shell, not Settings). */
  WORKLOAD: "/dashboard/workload",
  /** Organization-wide reporting surface. */
  REPORTS: "/reports",
} as const;
