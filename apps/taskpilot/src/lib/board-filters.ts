import type { TaskDTO } from "@/components/board/board-types";
import { richTextToPlain } from "@/lib/richtext/serialize";

export type BoardDueFilter = "overdue" | "this_week" | "no_due" | "has_due" | null;

export type BoardFilters = {
  searchQuery: string;
  assignee: string | null;
  priority: string | null;
  customerId: string | null;
  due: BoardDueFilter;
};

export function isBoardFilterActive(filters: BoardFilters): boolean {
  return (
    filters.searchQuery.trim().length > 0 ||
    filters.assignee !== null ||
    filters.priority !== null ||
    filters.customerId !== null ||
    filters.due !== null
  );
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfWeekSunday(d: Date): Date {
  const x = startOfDay(d);
  const day = x.getDay();
  const daysUntilSunday = day === 0 ? 0 : 7 - day;
  x.setDate(x.getDate() + daysUntilSunday);
  x.setHours(23, 59, 59, 999);
  return x;
}

function isTaskOverdue(task: TaskDTO): boolean {
  if (!task.dueDate) return false;
  const due = startOfDay(new Date(task.dueDate));
  return due.getTime() < startOfDay(new Date()).getTime();
}

function isDueThisWeek(task: TaskDTO): boolean {
  if (!task.dueDate) return false;
  const due = startOfDay(new Date(task.dueDate));
  const now = startOfDay(new Date());
  const end = endOfWeekSunday(now);
  return due.getTime() >= now.getTime() && due.getTime() <= end.getTime();
}

export function applyBoardFilters(items: TaskDTO[], filters: BoardFilters): TaskDTO[] {
  let result = items;

  if (filters.searchQuery.trim()) {
    const q = filters.searchQuery.toLowerCase().trim();
    result = result.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        richTextToPlain(t.description).toLowerCase().includes(q)
    );
  }

  if (filters.assignee) {
    if (filters.assignee === "__unassigned__") {
      result = result.filter((t) => !(t.assignees && t.assignees.length > 0));
    } else {
      result = result.filter((t) =>
        (t.assignees ?? []).some((a) => a.userId === filters.assignee)
      );
    }
  }

  if (filters.priority) {
    result = result.filter((t) => (t.priority ?? "medium") === filters.priority);
  }

  if (filters.customerId) {
    result = result.filter((t) =>
      (t.customers ?? []).some((c) => c.id === filters.customerId)
    );
  }

  if (filters.due === "overdue") {
    result = result.filter(isTaskOverdue);
  } else if (filters.due === "this_week") {
    result = result.filter(isDueThisWeek);
  } else if (filters.due === "no_due") {
    result = result.filter((t) => !t.dueDate);
  } else if (filters.due === "has_due") {
    result = result.filter((t) => Boolean(t.dueDate));
  }

  return result;
}

export const BOARD_DUE_FILTER_LABELS: Record<NonNullable<BoardDueFilter>, string> = {
  overdue: "Overdue",
  this_week: "Due this week",
  no_due: "No due date",
  has_due: "Has due date",
};
