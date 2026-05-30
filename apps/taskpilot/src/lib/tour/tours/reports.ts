import type { TourDefinition } from "@/lib/tour/types";

export const reportsHubTour: TourDefinition = {
  id: "reports.hub",
  match: (pathname) => pathname === "/reports",
  steps: [
    {
      id: "reports-sidebar",
      element: '[data-tour="reports-sidebar"]',
      title: "Reports navigation",
      description:
        "Browse all available reports from the sidebar. Each report answers a different question about your work.",
      side: "right",
    },
    {
      id: "reports-catalog",
      element: '[data-tour="reports-catalog"]',
      title: "Reports catalog",
      description:
        "Pick a report card to dive in. Available reports depend on your workspace and organization role.",
      side: "top",
    },
  ],
};

export const reportsTeamWorkloadTour: TourDefinition = {
  id: "reports.team-workload",
  match: (pathname) => pathname === "/reports/team-workload",
  steps: [
    {
      id: "reports-workload-sidebar",
      element: '[data-tour="reports-sidebar"]',
      title: "Reports navigation",
      description: "Switch between reports using the sidebar without leaving the reports area.",
      side: "right",
    },
    {
      id: "reports-workload-filters",
      element: '[data-tour="reports-workload-filters"]',
      title: "Filter workload",
      description:
        "Narrow by board, assignee, or date range to focus on the workload that matters right now.",
      side: "bottom",
    },
    {
      id: "reports-workload-kpis",
      element: '[data-tour="reports-workload-kpis"]',
      title: "Key metrics",
      description:
        "At-a-glance KPIs show open tasks, overdue items, and unassigned work across your workspace.",
      side: "bottom",
    },
    {
      id: "reports-workload-table",
      element: '[data-tour="reports-workload-table"]',
      title: "Assignee breakdown",
      description:
        "Drill into any assignee to see their open tasks. Use this to balance work across the team.",
      side: "top",
    },
  ],
};

function orgReportTour(
  id: string,
  pathname: string,
  contentTourId: string,
  title: string,
  description: string
): TourDefinition {
  return {
    id,
    match: (p) => p === pathname,
    requires: "orgAdmin",
    steps: [
      {
        id: `${id}-sidebar`,
        element: '[data-tour="reports-sidebar"]',
        title: "Reports navigation",
        description:
          "Open any organization report from the sidebar — tasks, worklogs, productivity, audit, customers, and members.",
        side: "right",
      },
      {
        id: `${id}-content`,
        element: `[data-tour="${contentTourId}"]`,
        title,
        description,
        side: "top",
      },
    ],
  };
}

export const reportsTasksTour = orgReportTour(
  "reports.tasks",
  "/reports/tasks",
  "reports-tasks-content",
  "Tasks report",
  "Track open vs completed tasks, overdue items, and creation trends across your organization."
);

export const reportsWorklogTour = orgReportTour(
  "reports.worklog",
  "/reports/worklog",
  "reports-worklog-content",
  "Worklog report",
  "See logged time by assignee, task, and period to understand where effort is going."
);

export const reportsProductivityTour = orgReportTour(
  "reports.productivity",
  "/reports/productivity",
  "reports-productivity-content",
  "Productivity report",
  "Analyze throughput, cycle time, and per-assignee output trends over time."
);

export const reportsAuditTour = orgReportTour(
  "reports.audit",
  "/reports/audit",
  "reports-audit-content",
  "Audit report",
  "Review activity trails and changes across your organization for compliance and oversight."
);

export const reportsCustomersTour = orgReportTour(
  "reports.customers",
  "/reports/customers",
  "reports-customers-content",
  "Customers report",
  "Monitor customer-linked tasks and engagement metrics across your organization."
);

export const reportsMembersTour = orgReportTour(
  "reports.members",
  "/reports/members",
  "reports-members-content",
  "Members report",
  "View team membership, roles, and activity summaries for your organization."
);

export const allReportsTours: TourDefinition[] = [
  reportsHubTour,
  reportsTeamWorkloadTour,
  reportsTasksTour,
  reportsWorklogTour,
  reportsProductivityTour,
  reportsAuditTour,
  reportsCustomersTour,
  reportsMembersTour,
];
