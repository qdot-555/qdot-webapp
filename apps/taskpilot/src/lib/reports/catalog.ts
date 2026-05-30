/**
 * Single source of truth for report metadata.
 *
 * Drives the Reports hub grid, sidebar, page headings, and any other surface
 * that needs to enumerate the reports available to a user. Adding a new report
 * here automatically exposes it in navigation.
 */

import {
  BarChart3,
  ClipboardList,
  ClipboardCheck,
  FileSearch,
  Timer,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { canAccessOrgReports, type OrgMembershipRole } from "@/lib/auth/roles";

/**
 * Access level for a report.
 *
 * - `workspace`: visible to any authenticated user with a workspace (no role check).
 * - `org_admin`: visible only to org members with `owner` or `admin` role.
 */
export type ReportAccess = "workspace" | "org_admin";

export interface ReportCatalogItem {
  /** Stable identifier (use in tests, URLs are derived separately). */
  id: string;
  /** Display title shown in the sidebar, hub grid, and page heading. */
  title: string;
  /** Short one-line description for the hub grid and tooltips. */
  description: string;
  /** Canonical in-app path for the report. */
  href: string;
  /** Lucide icon rendered alongside the title. */
  icon: LucideIcon;
  /** Access level used to gate visibility in nav surfaces. */
  access: ReportAccess;
}

/**
 * Canonical report catalog. Order here defines the order in nav and the hub.
 */
export const REPORT_CATALOG: readonly ReportCatalogItem[] = [
  {
    id: "team-workload",
    title: "Team workload",
    description: "Assignee load, overdue tasks, and unassigned work in your workspace.",
    href: "/reports/team-workload",
    icon: BarChart3,
    access: "workspace",
  },
  {
    id: "tasks",
    title: "Tasks",
    description: "Open vs completed, overdue, and creation/completion trends.",
    href: "/reports/tasks",
    icon: ClipboardList,
    access: "org_admin",
  },
  {
    id: "worklog",
    title: "Worklog",
    description: "Logged time by assignee, task, and period.",
    href: "/reports/worklog",
    icon: Timer,
    access: "org_admin",
  },
  {
    id: "productivity",
    title: "Productivity",
    description: "Throughput, cycle time, and per-assignee output trends.",
    href: "/reports/productivity",
    icon: TrendingUp,
    access: "org_admin",
  },
  {
    id: "audit",
    title: "Audit",
    description: "Recent activity, who changed what, and event volumes.",
    href: "/reports/audit",
    icon: FileSearch,
    access: "org_admin",
  },
  {
    id: "customers",
    title: "Customers",
    description: "Tasks and worklog grouped by customer.",
    href: "/reports/customers",
    icon: ClipboardCheck,
    access: "org_admin",
  },
  {
    id: "members",
    title: "Members",
    description: "Per-member task load, completions, and logged time.",
    href: "/reports/members",
    icon: Users,
    access: "org_admin",
  },
] as const;

/**
 * Reports the given role may see. Pass `null` for users without an org
 * membership to receive only workspace-scoped reports.
 */
export function getReportsForRole(
  role: OrgMembershipRole | null | undefined
): ReportCatalogItem[] {
  const isOrgAdmin = role ? canAccessOrgReports(role) : false;
  return REPORT_CATALOG.filter(
    (item) => item.access === "workspace" || (item.access === "org_admin" && isOrgAdmin)
  );
}

/**
 * Resolve the catalog entry for a given pathname. Matches the longest catalog
 * href that the pathname starts with, so `/reports/tasks?foo=1` and
 * `/reports/tasks/deep` both resolve to "Tasks".
 */
export function getReportByHref(pathname: string): ReportCatalogItem | undefined {
  return REPORT_CATALOG
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
