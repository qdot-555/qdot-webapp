"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlignLeft, GripVertical, Repeat } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { formatDueDateOnCard } from "@/lib/due-date-display";
import { formatDurationShort } from "@/lib/worklog/utils";
import type { TaskDTO } from "./board-types";

const PRIORITY_COLORS: Record<string, string> = {
  low: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  medium: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  high: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
  urgent: "bg-red-500/15 text-red-700 dark:text-red-400",
};

const PRIORITY_LABELS: Record<string, string> = {
  low: "Low",
  medium: "Med",
  high: "High",
  urgent: "Urgent",
};

function TimeTrackingStrip({
  loggedMinutes,
  originalEstimateMinutes,
  worklogCount,
}: {
  readonly loggedMinutes: number;
  readonly originalEstimateMinutes: number | null;
  readonly worklogCount: number;
}) {
  const hasEstimate = originalEstimateMinutes != null && originalEstimateMinutes > 0;
  const ratio = hasEstimate ? loggedMinutes / (originalEstimateMinutes as number) : 0;
  const over = hasEstimate && loggedMinutes > (originalEstimateMinutes as number);
  const near = hasEstimate && !over && ratio >= 0.9;
  const fillPercent = hasEstimate
    ? Math.min(ratio, 1) * 100
    : loggedMinutes > 0
      ? 100
      : 0;
  const overByMinutes = over
    ? loggedMinutes - (originalEstimateMinutes as number)
    : 0;

  const barColor = over
    ? "bg-red-500"
    : near
      ? "bg-amber-500"
      : hasEstimate
        ? "bg-emerald-500"
        : "bg-muted-foreground/40";

  const summaryText = hasEstimate
    ? `${formatDurationShort(loggedMinutes)} / ${formatDurationShort(originalEstimateMinutes)}`
    : `${formatDurationShort(loggedMinutes)} logged`;

  const logsText =
    worklogCount > 0
      ? `${worklogCount} ${worklogCount === 1 ? "log" : "logs"}`
      : null;

  return (
    <div className="space-y-1">
      <div
        className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={hasEstimate ? Math.round(ratio * 100) : 0}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Time logged versus estimate"
      >
        <div
          className={`h-full ${barColor} transition-[width] duration-300`}
          style={{ width: `${fillPercent}%` }}
        />
      </div>
      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground tabular-nums">
        <span
          className={
            over ? "font-medium text-red-700 dark:text-red-400" : undefined
          }
        >
          {summaryText}
        </span>
        {over ? (
          <span className="font-medium text-red-700 dark:text-red-400">
            · {formatDurationShort(overByMinutes)} over
          </span>
        ) : null}
        {logsText ? (
          <>
            <span aria-hidden>·</span>
            <span>{logsText}</span>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function TaskCard({
  task,
  onClick,
  dragDisabled,
  isMoveSaving,
}: {
  readonly task: TaskDTO;
  readonly onClick?: () => void;
  readonly dragDisabled?: boolean;
  /** True while column/order is being persisted after drag. */
  readonly isMoveSaving?: boolean;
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
    customerName,
    description,
    originalEstimateMinutes,
    loggedMinutes,
    worklogCount,
  } = task;
  const loggedMinutesValue = loggedMinutes ?? 0;
  const worklogCountValue = worklogCount ?? 0;
  const showTimeStrip =
    loggedMinutesValue > 0 ||
    (originalEstimateMinutes != null && originalEstimateMinutes > 0);
  const isRecurringTemplate = Boolean(recurrenceType && !recurrenceTemplateId);
  const hasDescription = Boolean(description?.trim());
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    disabled: dragDisabled || isMoveSaving,
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : isMoveSaving ? 0.85 : 1,
    scale: isDragging ? 1.02 : 1,
  };
  const priorityClass = PRIORITY_COLORS[priority ?? "medium"] ?? PRIORITY_COLORS.medium;
  const priorityLabel = PRIORITY_LABELS[priority ?? "medium"] ?? PRIORITY_LABELS.medium;
  const dueDisplay = formatDueDateOnCard(dueDate);
  const isOverdue = dueDisplay?.overdueDays != null;

  const openTask = () => onClick?.();

  return (
    <div
      ref={setNodeRef}
      data-task-id={id}
      style={style}
      className={`
        group relative flex gap-1 rounded-lg border p-2.5 mb-2.5 text-sm
        bg-white dark:bg-slate-800
        shadow-sm hover:shadow-md
        transition-all duration-200 ease-out
        hover:border-primary/30 hover:-translate-y-0.5
        ${isOverdue ? "border-l-[3px] border-l-red-500/80" : ""}
        ${isDragging ? "shadow-lg ring-2 ring-primary/20 z-10" : ""}
        ${isMoveSaving ? "pointer-events-none" : ""}
      `}
    >
      {isMoveSaving && (
        <div className="absolute right-2 top-2 z-10" aria-hidden>
          <LoadingSpinner size="sm" />
        </div>
      )}
      {!dragDisabled ? (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          className={`
            mt-0.5 flex h-7 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded
            text-muted-foreground/50 opacity-70 transition-opacity hover:bg-muted/80 hover:opacity-100
            active:cursor-grabbing
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
          `}
          aria-label="Drag to reorder"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <GripVertical className="h-4 w-4" aria-hidden />
        </button>
      ) : null}

      <div
        role={onClick ? "button" : undefined}
        tabIndex={onClick ? 0 : undefined}
        onClick={openTask}
        onKeyDown={(e) => {
          if (!onClick) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openTask();
          }
        }}
        className={`
          min-w-0 flex-1 space-y-1.5 rounded-md py-0.5 pl-0 pr-0
          ${onClick ? "cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background" : ""}
        `}
      >
        <div className="flex items-start gap-2">
          <span className="flex-1 min-w-0 font-medium leading-snug">{title}</span>
          <div className="flex shrink-0 items-center gap-1">
            {isRecurringTemplate && (
              <span
                className="inline-flex rounded border border-border/60 bg-muted/50 p-0.5 text-muted-foreground"
                title="Recurring task"
              >
                <Repeat className="h-3 w-3" aria-hidden />
                <span className="sr-only">Recurring task</span>
              </span>
            )}
            {priority && (
              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${priorityClass}`}>
                {priorityLabel}
              </span>
            )}
          </div>
        </div>
        {(customerName || hasDescription) && (
          <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
            {customerName ? (
              <span className="min-w-0 truncate" title={customerName}>
                {customerName}
              </span>
            ) : null}
            {hasDescription ? (
              <span className="inline-flex shrink-0 items-center gap-0.5" title="Has description">
                <AlignLeft className="h-3 w-3" aria-hidden />
                <span className="sr-only">Has description</span>
              </span>
            ) : null}
          </div>
        )}
        {showTimeStrip ? (
          <TimeTrackingStrip
            loggedMinutes={loggedMinutesValue}
            originalEstimateMinutes={originalEstimateMinutes ?? null}
            worklogCount={worklogCountValue}
          />
        ) : null}
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {assigneeDisplayName ? (
              <>
                <Avatar className="h-5 w-5 shrink-0">
                  <AvatarImage src={assigneeAvatarUrl ?? undefined} />
                  <AvatarFallback className="text-[10px]">
                    {assigneeDisplayName.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span className="truncate">{assigneeDisplayName}</span>
              </>
            ) : (
              <span className="truncate text-muted-foreground/90 italic">Unassigned</span>
            )}
          </div>
          {dueDisplay ? (
            <div
              className="flex shrink-0 flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5"
              aria-label={dueDisplay.ariaLabel}
            >
              <span className="tabular-nums text-muted-foreground">{dueDisplay.dateShort}</span>
              {dueDisplay.overdueDays != null ? (
                <span
                  className="inline-flex rounded-md border border-red-500/55 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums tracking-tight text-red-700 dark:text-red-400"
                  title={
                    dueDisplay.overdueDays === 1
                      ? "1 day past due date"
                      : `${dueDisplay.overdueDays} days past due date`
                  }
                >
                  {dueDisplay.overdueDays === 1 ? "1 day late" : `${dueDisplay.overdueDays}d late`}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
