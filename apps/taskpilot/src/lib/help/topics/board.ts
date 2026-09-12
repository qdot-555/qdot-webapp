/**
 * Boards, tasks and workspaces — what most questions are about.
 *
 * Written from the board and dashboard tours in `src/lib/tour/tours`, so the
 * assistant describes the buttons that are on the page rather than the ones a
 * Kanban app usually has.
 */

import type { HelpTopic } from "@/lib/help/types";

export const boardTopics: HelpTopic[] = [
  {
    id: "board-create",
    question: "How do I create a board?",
    answer:
      "Open Boards and choose New board. A board belongs to the workspace selected in the header, so pick the workspace first — you can also duplicate an existing board instead of starting empty.",
    href: "/board",
    linkLabel: "Open Boards",
    keywords: ["board", "new", "create", "make", "start", "kanban", "duplicate"],
  },
  {
    id: "task-create",
    question: "How do I add a task?",
    answer:
      "Open a board and use Add task, or add one inline at the foot of a column. A task carries a title, assignee, due date and priority, and it lands in whichever column you chose.",
    href: "/board",
    linkLabel: "Open Boards",
    keywords: ["task", "add", "create", "new", "assign", "due date", "priority"],
  },
  {
    id: "task-move",
    question: "How do I move a task to another column?",
    answer:
      "Drag the card. Grab it anywhere, drop it in another column, and the task's status changes with it; on a touch screen press and hold briefly before dragging. A plain click opens the task instead of moving it.",
    keywords: [
      "move",
      "drag",
      "drop",
      "reorder",
      "column",
      "status",
      "change",
      "kanban",
      "stage",
    ],
  },
  {
    id: "task-find",
    question: "How do I find a task?",
    answer:
      "Search on the board matches a title or description across every column. Filters narrow the board by assignee, priority, customer or due date, so you see only the work you are looking at right now.",
    keywords: ["find", "search", "filter", "lookup", "overdue", "assignee"],
  },
  {
    id: "board-columns",
    question: "Can I rename a board or add columns?",
    answer:
      "Yes — the board menu renames or duplicates the board, adds columns, and opens the board's own settings. Columns are the stages your work moves through.",
    keywords: ["rename", "column", "add", "settings", "workflow", "stage", "edit"],
  },
  {
    id: "workspace",
    question: "What is a workspace?",
    answer:
      "A workspace keeps one team's boards and data apart from another's. Switch with the workspace picker in the header — the dashboard, boards and reports all follow whatever is selected.",
    keywords: [
      "workspace",
      "switch",
      "change",
      "team",
      "separate",
      "multiple",
      "select",
    ],
  },
];
