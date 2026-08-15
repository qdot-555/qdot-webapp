/**
 * Canonical in-app paths for primary surfaces (avoid hardcoding URLs in multiple configs).
 */

export const APP_ROUTES = {
  /** Team assignee workload, now part of the Reports hub. */
  WORKLOAD: "/reports/team-workload",
  /** Organization-wide reporting surface. */
  REPORTS: "/reports",
  /** Owner/admin File Explorer (customer → Indian FY → files). */
  FILES: "/files",
  FILES_CUSTOMER: (customerId: string) => `/files/customers/${customerId}`,
  FILES_CUSTOMER_FY: (customerId: string, fyKey: string) =>
    `/files/customers/${customerId}/fy/${fyKey}`,
} as const;
