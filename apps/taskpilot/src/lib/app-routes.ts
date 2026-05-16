/**
 * Canonical in-app paths for primary surfaces (avoid hardcoding URLs in multiple configs).
 */

export const APP_ROUTES = {
  /** Team assignee workload, now part of the Reports hub. */
  WORKLOAD: "/reports/team-workload",
  /** Organization-wide reporting surface. */
  REPORTS: "/reports",
} as const;
