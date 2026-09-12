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
        "This page greets you by name and shows the workspace you are in. Every app lives in the apps menu at the top right, so this screen stays clear for the one thing below.",
      side: "bottom",
    },
    {
      id: "dashboard-assistant",
      element: '[data-tour="dashboard-assistant"]',
      title: "Ask, or just say what you want",
      description:
        "Ask a question about TaskPilot and get the answer with a link to the page that does it — or tell it to do something: “create a board called Site Work”, “invite ravi@example.com as admin”, “add a product called Cement Bag at ₹450, hsn 2523, 18% gst”. It shows exactly what it will do, and what it could not work out, and waits for you to confirm. You can attach a screenshot, a bill or a text file to ask about it; the file is read for the answer and kept nowhere.",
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
