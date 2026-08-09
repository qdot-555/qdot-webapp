import type { TourDefinition } from "@/lib/tour/types";

function isBoardDetailPath(pathname: string): boolean {
  return (
    pathname.startsWith("/board/") &&
    pathname !== "/board" &&
    !pathname.endsWith("/workflow")
  );
}

export const boardTour: TourDefinition = {
  id: "board",
  match: isBoardDetailPath,
  steps: [
    {
      id: "board-switcher",
      element: '[aria-label="Switch board"]',
      title: "Switch boards",
      description:
        "Move between boards in your workspace, duplicate a board, or create a new one without leaving the page.",
      side: "bottom",
    },
    {
      id: "board-add-task",
      element: '[data-tour="board-add-task"]',
      title: "Add a task",
      description:
        "Create tasks with titles, assignees, due dates, and more. New tasks land in the column you choose.",
      side: "bottom",
    },
    {
      id: "board-search",
      element: '[aria-label="Search tasks"]',
      title: "Search tasks",
      description:
        "Find tasks quickly by title or description. Search works across every column on the board.",
      side: "bottom",
    },
    {
      id: "board-filters",
      element: '[data-tour="board-filters"]',
      title: "Filter your view",
      description:
        "Narrow tasks by assignee, priority, customer, or due date so you focus on what matters right now.",
      side: "bottom",
    },
    {
      id: "board-menu",
      element: '[aria-label="Board menu"]',
      title: "Board options",
      description:
        "Rename or duplicate the board, add columns, adjust board settings, and manage other board options from this menu.",
      side: "bottom",
    },
    {
      id: "task-drag-handle",
      element: '[data-tour="task-drag-handle"]',
      title: "Drag tasks to move them",
      description:
        "Grab anywhere on a task card to drag it — reorder within a column or drop it in another column to update its status. On touch devices, press and hold briefly, then drag. Click a card to open it.",
      side: "right",
    },
    {
      id: "board-columns",
      element: '[data-tour="board-columns"]',
      title: "Kanban columns",
      description:
        "Columns represent stages of work. Drag tasks between columns to update status, or add tasks inline in each column.",
      side: "right",
    },
  ],
};
