import type { TourDefinition } from "@/lib/tour/types";

export const portalHubTour: TourDefinition = {
  id: "portal.hub",
  match: (pathname) => pathname === "/portal",
  requires: "customer",
  steps: [
    {
      id: "portal-header",
      element: '[data-tour="portal-header"]',
      title: "Customer portal",
      description:
        "When your organization shares work with you as a customer, your boards and tasks appear here. Everything in this area is read-only.",
      side: "bottom",
    },
    {
      id: "portal-boards",
      element: '[data-tour="portal-boards"]',
      title: "Your boards",
      description:
        "Select a board to view tasks created for you. If you belong to multiple workspaces, boards are grouped by workspace.",
      side: "top",
    },
  ],
};

export const portalBoardTour: TourDefinition = {
  id: "portal.board",
  match: (pathname) => pathname.startsWith("/portal/board/"),
  requires: "customer",
  steps: [
    {
      id: "portal-board-view",
      element: '[data-tour="portal-board-view"]',
      title: "Read-only board",
      description:
        "This board shows tasks created for you. You can view details but cannot edit or move tasks.",
      side: "bottom",
    },
    {
      id: "portal-board-columns",
      element: '[data-tour="board-columns"]',
      title: "Task columns",
      description:
        "Tasks are organized by status columns. Click a task to see its full details and any updates.",
      side: "right",
    },
  ],
};
