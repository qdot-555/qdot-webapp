"use client";

import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Repeat } from "lucide-react";
import type { TaskDTO } from "./board-types";

const PRIORITY_COLORS: Record<string, string> = {
  low: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  medium: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  high: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
  urgent: "bg-red-500/15 text-red-700 dark:text-red-400",
};

function formatDueDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  const isOverdue = d < today;
  const formatted = d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: d.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
  });
  return isOverdue ? `${formatted} (overdue)` : formatted;
}

export function TaskCard({
  task,
  onClick,
  dragDisabled,
}: {
  readonly task: TaskDTO;
  readonly onClick?: () => void;
  readonly dragDisabled?: boolean;
}) {
  const {
    id,
    title,
    priority,
    assigneeDisplayName,
    assigneeAvatarUrl,
    dueDate,
    recurrenceType,
    recurrenceTemplateId,
  } = task;
  const isRecurringTemplate = Boolean(recurrenceType && !recurrenceTemplateId);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: dragDisabled,
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    scale: isDragging ? 1.02 : 1,
    cursor: isDragging ? "grabbing" : "pointer",
  };
  const priorityClass = PRIORITY_COLORS[priority ?? "medium"] ?? PRIORITY_COLORS.medium;
  const dueStr = formatDueDate(dueDate);
  const isOverdue = dueStr?.includes("overdue");
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(dragDisabled ? {} : { ...attributes, ...listeners })}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick();
        }
      }}
      role="button"
      tabIndex={0}
      className={`
        group relative rounded-lg border p-3 mb-2.5 text-sm
        bg-white dark:bg-slate-800
        shadow-sm hover:shadow-md
        transition-all duration-200 ease-out
        hover:border-primary/30 hover:-translate-y-0.5
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
        ${isDragging ? "shadow-lg ring-2 ring-primary/20" : ""}
      `}
    >
      <div className="absolute left-1 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-40 transition-opacity pointer-events-none">
        <svg className="h-4 w-4 text-muted-foreground" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="9" cy="6" r="1.5" />
          <circle cx="15" cy="6" r="1.5" />
          <circle cx="9" cy="12" r="1.5" />
          <circle cx="15" cy="12" r="1.5" />
          <circle cx="9" cy="18" r="1.5" />
          <circle cx="15" cy="18" r="1.5" />
        </svg>
      </div>
      <div className="pl-4 space-y-2">
        <div className="flex items-start gap-2">
          <span className="flex-1 min-w-0">{title}</span>
          <div className="flex shrink-0 gap-1">
            {isRecurringTemplate && (
              <Badge variant="secondary" className="text-[10px] font-normal px-1.5 py-0">
                <Repeat className="h-3 w-3 mr-0.5" />
                Recurring
              </Badge>
            )}
            {priority && (
              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${priorityClass}`}>
                {priority}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          {assigneeDisplayName && (
            <div className="flex items-center gap-1.5 min-w-0">
              <Avatar className="h-5 w-5">
                <AvatarImage src={assigneeAvatarUrl ?? undefined} />
                <AvatarFallback className="text-[10px]">
                  {assigneeDisplayName.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="truncate">{assigneeDisplayName}</span>
            </div>
          )}
          {dueStr && (
            <span
              className={`shrink-0 ${isOverdue ? "text-red-600 dark:text-red-400 font-medium" : ""}`}
            >
              {dueStr}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
