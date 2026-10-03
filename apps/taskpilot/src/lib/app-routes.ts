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

  /** Personal / account settings shell. */
  SETTINGS: "/settings",
  SETTINGS_PROFILE: "/settings/profile",
  SETTINGS_EMPLOYEE_PROFILE: "/settings/employee-profile",
  SETTINGS_NOTIFICATIONS: "/settings/notifications",

  /** Organization settings shell (scoped via ?workspace= without switching active workspace). */
  ORG_SETTINGS_HUB: "/settings/organization/hub",
  ORG_COMPANY_PROFILE: "/settings/organization",
  ORG_SETUP: "/settings/organization/setup",
  ORG_STRUCTURE: "/settings/organization-structure",
  ORG_TEAM: "/settings/team",
  ORG_CUSTOMERS: "/settings/customers",
  ORG_INTEGRATIONS: "/settings/integrations",
  ORG_STORAGE: "/settings/integrations/storage",
  ORG_CREDENTIALS: "/settings/password",
} as const;

/** Query param that scopes Organization Settings to a workspace without switching. */
export const ORG_SETTINGS_WORKSPACE_PARAM = "workspace";

/** Build an organization-settings URL scoped to a specific workspace id. */
export function orgSettingsHref(
  path: string,
  workspaceId: string | null | undefined
): string {
  if (!workspaceId) return path;
  const url = new URL(path, "http://local.invalid");
  url.searchParams.set(ORG_SETTINGS_WORKSPACE_PARAM, workspaceId);
  return `${url.pathname}${url.search}`;
}
