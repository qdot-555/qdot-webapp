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
        "View boards and tasks shared with you as a customer. This is a read-only view of work created for you.",
      side: "bottom",
    },
    {
      id: "portal-boards",
      element: '[data-tour="portal-boards"]',
      title: "Your boards",
      description:
        "Open a board to see tasks assigned to you. Boards are grouped by workspace when applicable.",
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
