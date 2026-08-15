import type { TourDefinition } from "@/lib/tour/types";

export const dashboardTour: TourDefinition = {
  id: "dashboard",
  match: (pathname) => pathname === "/dashboard",
  steps: [
    {
      id: "dashboard-brand",
      element: '[data-tour="dashboard-brand"]',
      title: "Welcome to TaskPilot",
      description:
        "TaskPilot is your home for boards, tasks, reports, and team settings. Click the logo anytime to return to this dashboard.",
      side: "bottom",
    },
    {
      id: "dashboard-greeting",
      element: '[data-tour="dashboard-greeting"]',
      title: "Your dashboard home",
      description:
        "This page greets you by name and summarizes your active workspace — your starting point each time you sign in.",
      side: "bottom",
    },
    {
      id: "dashboard-workspace",
      element: '[aria-label="Select workspace"]',
      title: "Switch workspaces",
      description:
        "Workspaces keep each team's boards and data separate. Switch here when you belong to more than one workspace.",
      side: "bottom",
    },
    {
      id: "dashboard-quick-actions",
      element: '[data-tour="dashboard-quick-actions"]',
      title: "Quick actions",
      description:
        "Jump straight to Boards, Files (admins), Reports, Team workload, or Settings. These cards are the fastest way to reach each area of TaskPilot.",
      side: "top",
    },
    {
      id: "dashboard-files",
      element: '[data-tour="dashboard-files"]',
      title: "Customer files",
      description:
        "Owners and admins can browse uploaded task files by customer and Indian financial year. Open a folder here, or jump in from a task or customer profile.",
      side: "top",
    },
    {
      id: "dashboard-boards-quick",
      element: '[data-tour="dashboard-boards-quick"]',
      title: "Open your boards",
      description:
        "Open Kanban boards from here. Pick a recent board below, or scroll down to create a new one.",
      side: "top",
    },
    {
      id: "dashboard-reports",
      element: '[data-tour="dashboard-reports"]',
      title: "Reports & analytics",
      description:
        "Track team workload, productivity, audit trails, and more. Start here when you need insight into how work is flowing.",
      side: "top",
    },
    {
      id: "dashboard-workload",
      element: '[data-tour="dashboard-workload"]',
      title: "Team workload",
      description:
        "See who is carrying what and drill into open tasks by assignee — helpful for balancing work across the team.",
      side: "top",
    },
    {
      id: "dashboard-boards",
      element: '[data-tour="dashboard-boards"]',
      title: "Your boards",
      description:
        "Recent boards appear here for one-click access. If you are just getting started, use New board to create your first Kanban board.",
      side: "top",
    },
    {
      id: "dashboard-notifications",
      element: '[aria-label="Notifications"]',
      title: "Stay in the loop",
      description:
        "Notifications alert you to assignments, mentions, and important updates so nothing slips through the cracks.",
      side: "bottom",
    },
    {
      id: "dashboard-shortcuts",
      element: 'nav[aria-label="App shortcuts"]',
      title: "Quick app shortcuts",
      description:
        "Pin your most-used apps here for one-click access. Customize shortcuts from the apps menu on the right.",
      side: "bottom",
    },
    {
      id: "dashboard-apps",
      element: '[aria-label="Open apps menu"]',
      title: "Apps menu",
      description:
        "Open the apps grid to jump between TaskPilot surfaces and pin favorites to your shortcut bar.",
      side: "bottom",
    },
  ],
};
