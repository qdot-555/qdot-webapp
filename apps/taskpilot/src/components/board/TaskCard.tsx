"use client";

import { useEffect, useRef } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { RichTextContent } from "@/components/richtext/RichTextContent";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Building2,
  CalendarDays,
  ChevronDown,
  MessageSquare,
  Repeat,
} from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { formatDueDateOnCard } from "@/lib/due-date-display";
import { formatDurationShort } from "@/lib/worklog/utils";
import type { TaskDTO } from "./board-types";
import {
  PRIORITY_DOT,
  PRIORITY_LABELS,
  PRIORITY_PILL,
  priorityKey,
} from "@/lib/task-priority-styles";
import { cn } from "@/lib/utils";

const PRIORITY_ACCENT: Record<string, string> = {
  low: "from-emerald-500/80 to-emerald-500/20",
  medium: "from-amber-500/80 to-amber-500/20",
  high: "from-orange-500/80 to-orange-500/20",
  urgent: "from-red-500/90 to-red-500/25",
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

function MetaChip({
  children,
  className,
  title,
}: {
  readonly children: React.ReactNode;
  readonly className?: string;
  readonly title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium leading-none",
        "bg-muted/70 text-muted-foreground ring-1 ring-inset ring-border/50",
        className
      )}
    >
      {children}
    </span>
  );
}

export function TaskCard({
  task,
  onClick,
  dragDisabled,
  isMoveSaving,
  expanded = false,
  onToggleExpanded,
  dragTourAnchor = false,
}: {
  readonly task: TaskDTO;
  readonly onClick?: () => void;
  readonly dragDisabled?: boolean;
  /** True while column/order is being persisted after drag. */
  readonly isMoveSaving?: boolean;
  readonly expanded?: boolean;
  readonly onToggleExpanded?: () => void;
  /** Marks this card's handle as the onboarding tour anchor. */
  readonly dragTourAnchor?: boolean;
}) {
  const {
    id,
    title,
    priority,
    assignees,
    dueDate,
    recurrenceType,
    recurrenceTemplateId,
    customers,
    description,
    originalEstimateMinutes,
    loggedMinutes,
    worklogCount,
    commentCount,
  } = task;
  const loggedMinutesValue = loggedMinutes ?? 0;
  const worklogCountValue = worklogCount ?? 0;
  const commentCountValue = commentCount ?? 0;
  const showTimeStrip =
    loggedMinutesValue > 0 ||
    (originalEstimateMinutes != null && originalEstimateMinutes > 0);
  const isRecurringTemplate = Boolean(recurrenceType && !recurrenceTemplateId);
  const hasDescription = Boolean(description?.trim());
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    disabled: dragDisabled || isMoveSaving,
  });
  const dragEnabled = !dragDisabled && !isMoveSaving;
  const suppressOpenAfterDragRef = useRef(false);
  useEffect(() => {
    if (isDragging) suppressOpenAfterDragRef.current = true;
  }, [isDragging]);

  const { onKeyDown: dragKeyDown, ...dragListenersRest } = listeners ?? {};

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : isMoveSaving ? 0.85 : 1,
    scale: isDragging ? 1.02 : 1,
  };
  const pKey = priorityKey(priority);
  const priorityDot = PRIORITY_DOT[pKey];
  const priorityPill = PRIORITY_PILL[pKey];
  const priorityLabel = PRIORITY_LABELS[pKey];
  const priorityLabelShort = priorityLabel === "Medium" ? "Med" : priorityLabel;
  const dueDisplay = formatDueDateOnCard(dueDate);
  const isOverdue = dueDisplay?.overdueDays != null;
  const accentGradient = isOverdue
    ? "from-red-500 to-red-500/30"
    : PRIORITY_ACCENT[pKey] ?? PRIORITY_ACCENT.medium;

  const openTask = () => {
    if (suppressOpenAfterDragRef.current) {
      suppressOpenAfterDragRef.current = false;
      return;
    }
    onClick?.();
  };

  const handleToggleExpanded = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onToggleExpanded?.();
  };

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (dragEnabled && dragKeyDown) {
      dragKeyDown(e);
      if (e.defaultPrevented) return;
    }
    if (!onClick) return;
    // Enter opens; Space is reserved for dnd-kit when drag is enabled.
    if (e.key === "Enter" || (e.key === " " && !dragEnabled)) {
      e.preventDefault();
      openTask();
    }
  };

  const taskCustomers = customers ?? [];
  const firstCustomerName = taskCustomers[0]?.customerName ?? null;
  const extraCustomerCount = Math.max(0, taskCustomers.length - 1);
  const customerDisplayLabel = firstCustomerName
    ? extraCustomerCount > 0
      ? `${firstCustomerName} +${extraCustomerCount}`
      : firstCustomerName
    : null;
  const customerTitle =
    taskCustomers.length > 0
      ? taskCustomers.map((c) => c.customerName).join(", ")
      : undefined;

  const hasCompactMeta =
    Boolean(priority) ||
    Boolean(customerDisplayLabel) ||
    commentCountValue > 0 ||
    Boolean(dueDisplay);

  return (
    <div
      ref={setNodeRef}
      data-task-id={id}
      data-expanded={expanded ? "true" : "false"}
      {...(dragTourAnchor ? { "data-tour": "task-drag-handle" } : {})}
      {...(dragEnabled ? { ...attributes, ...dragListenersRest } : {})}
      role={onClick || dragEnabled ? "button" : undefined}
      tabIndex={onClick || dragEnabled ? 0 : undefined}
      aria-label={
        dragEnabled
          ? `Task: ${title}. Drag to move, press Enter to open.`
          : onClick
            ? `Task: ${title}`
            : undefined
      }
      onClick={onClick ? openTask : undefined}
      onKeyDown={handleCardKeyDown}
      style={style}
      className={cn(
        "group/card relative mb-1.5 overflow-hidden rounded-lg border text-sm text-left",
        "bg-card/95 shadow-sm backdrop-blur-[2px]",
        "transition-[box-shadow,border-color,transform] duration-200 ease-out",
        "hover:border-primary/25 hover:shadow-md",
        isOverdue && !expanded && "border-l-[3px] border-l-red-500/80",
        isDragging && "z-10 shadow-lg ring-2 ring-primary/20",
        isMoveSaving && "pointer-events-none",
        dragEnabled && "cursor-grab touch-none select-none active:cursor-grabbing",
        onClick &&
          !dragEnabled &&
          "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        dragEnabled &&
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        expanded &&
          "border-primary/25 shadow-md ring-1 ring-primary/10 bg-gradient-to-b from-card to-muted/20"
      )}
    >
      {/* Priority / overdue accent rail */}
      <div
        className={cn(
          "pointer-events-none absolute inset-y-0 left-0 w-[3px] bg-gradient-to-b opacity-0 transition-opacity duration-200",
          accentGradient,
          (expanded || isOverdue) && "opacity-100"
        )}
        aria-hidden
      />

      {isMoveSaving && (
        <div className="absolute right-2 top-2 z-10" aria-hidden>
          <LoadingSpinner size="sm" />
        </div>
      )}

      <div className="p-2">
        <div className="min-w-0 space-y-1">
          <div className="flex items-start gap-1">
            <span
              className={cn(
                "min-w-0 flex-1 text-sm font-medium leading-tight tracking-tight text-foreground",
                expanded ? "line-clamp-4" : "line-clamp-2"
              )}
            >
              {title}
            </span>
            <div className="flex shrink-0 items-center gap-0.5">
              {isRecurringTemplate ? (
                <span
                  className="inline-flex rounded-md border border-border/60 bg-muted/50 p-1 text-muted-foreground"
                  title="Recurring task"
                >
                  <Repeat className="h-3 w-3" aria-hidden />
                  <span className="sr-only">Recurring task</span>
                </span>
              ) : null}
              {onToggleExpanded ? (
                <button
                  type="button"
                  className={cn(
                    "inline-flex h-5 w-5 items-center justify-center rounded-md text-muted-foreground",
                    "opacity-0 transition-[opacity,background-color,color,transform] duration-150",
                    "group-hover/card:opacity-100 hover:bg-muted hover:text-foreground",
                    "focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    expanded && "opacity-100 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
                  )}
                  aria-expanded={expanded}
                  aria-label={expanded ? "Show less" : "Show more"}
                  onClick={handleToggleExpanded}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      handleToggleExpanded(e);
                    } else {
                      e.stopPropagation();
                    }
                  }}
                >
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 transition-transform duration-200 ease-out motion-reduce:transition-none",
                      expanded && "rotate-180"
                    )}
                    aria-hidden
                  />
                </button>
              ) : null}
            </div>
          </div>

          {/* Compact meta — icon row */}
          {!expanded && hasCompactMeta ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
              {priority ? (
                <span
                  className="inline-flex items-center gap-1"
                  title={`Priority: ${priorityLabelShort}`}
                >
                  <span
                    className={cn("h-2 w-2 shrink-0 rounded-full", priorityDot)}
                    aria-hidden
                  />
                  <span className="sr-only">{priorityLabelShort}</span>
                </span>
              ) : null}
              {customerDisplayLabel ? (
                <span className="min-w-0 max-w-[140px] truncate" title={customerTitle}>
                  {customerDisplayLabel}
                </span>
              ) : null}
              {commentCountValue > 0 ? (
                <span
                  className="inline-flex shrink-0 items-center gap-0.5 tabular-nums"
                  title={`${commentCountValue} ${commentCountValue === 1 ? "comment" : "comments"}`}
                >
                  <MessageSquare className="h-3 w-3" aria-hidden />
                  <span>{commentCountValue}</span>
                </span>
              ) : null}
              {dueDisplay ? (
                <span
                  className={cn(
                    "tabular-nums",
                    dueDisplay.overdueDays != null &&
                      "font-medium text-red-700 dark:text-red-400"
                  )}
                  title={dueDisplay.ariaLabel}
                >
                  {dueDisplay.dateShort}
                  {dueDisplay.overdueDays != null
                    ? ` · ${dueDisplay.overdueDays === 1 ? "1d late" : `${dueDisplay.overdueDays}d late`}`
                    : ""}
                </span>
              ) : null}
            </div>
          ) : null}

          {/* Expanded preview panel */}
          {expanded ? (
            <div
              className={cn(
                "space-y-2 pt-0.5",
                "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-1 motion-safe:duration-200"
              )}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {priority ? (
                  <MetaChip
                    className={cn(priorityPill, "ring-0")}
                    title={`Priority: ${priorityLabel}`}
                  >
                    <span
                      className={cn("h-1.5 w-1.5 shrink-0 rounded-full", priorityDot)}
                      aria-hidden
                    />
                    {priorityLabel}
                  </MetaChip>
                ) : null}
                {customerDisplayLabel ? (
                  <MetaChip title={customerTitle} className="max-w-[180px]">
                    <Building2 className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
                    <span className="truncate">{customerDisplayLabel}</span>
                  </MetaChip>
                ) : null}
                {dueDisplay ? (
                  <MetaChip
                    title={dueDisplay.ariaLabel}
                    className={
                      dueDisplay.overdueDays != null
                        ? "bg-red-500/10 text-red-800 ring-red-500/20 dark:text-red-300"
                        : undefined
                    }
                  >
                    <CalendarDays className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
                    <span className="tabular-nums">
                      {dueDisplay.dateShort}
                      {dueDisplay.overdueDays != null
                        ? ` · ${dueDisplay.overdueDays === 1 ? "1d late" : `${dueDisplay.overdueDays}d late`}`
                        : ""}
                    </span>
                  </MetaChip>
                ) : null}
                {commentCountValue > 0 ? (
                  <MetaChip
                    title={`${commentCountValue} ${commentCountValue === 1 ? "comment" : "comments"}`}
                  >
                    <MessageSquare className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
                    <span className="tabular-nums">{commentCountValue}</span>
                  </MetaChip>
                ) : null}
              </div>

              {hasDescription ? (
                <div className="relative overflow-hidden rounded-lg bg-muted/40 ring-1 ring-inset ring-border/40">
                  <div className="line-clamp-5 max-h-[7.5rem] overflow-hidden px-2.5 py-2 text-xs leading-relaxed text-muted-foreground [&_.rich-text-content]:text-xs [&_.rich-text-content]:leading-relaxed [&_p]:mb-1 [&_p:last-child]:mb-0">
                    <RichTextContent
                      value={description}
                      className="text-xs text-muted-foreground"
                    />
                  </div>
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-muted/90 to-transparent"
                    aria-hidden
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          {showTimeStrip ? (
            <TimeTrackingStrip
              loggedMinutes={loggedMinutesValue}
              originalEstimateMinutes={originalEstimateMinutes ?? null}
              worklogCount={worklogCountValue}
            />
          ) : null}

          {assignees && assignees.length > 0 ? (
            <div
              className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
              title={assignees.map((a) => a.displayName ?? "Unknown").join(", ")}
            >
              <div className="flex shrink-0 -space-x-1.5">
                {assignees.slice(0, 3).map((a) => (
                  <Avatar
                    key={a.userId}
                    className="h-5 w-5 ring-1 ring-border/60 ring-offset-0"
                  >
                    <AvatarImage src={a.avatarUrl ?? undefined} />
                    <AvatarFallback className="text-[9px]">
                      {(a.displayName ?? "?").slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                ))}
                {assignees.length > 3 ? (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[9px] font-medium ring-1 ring-border/60">
                    +{assignees.length - 3}
                  </span>
                ) : null}
              </div>
              <span className="truncate">
                {assignees.length === 1
                  ? (assignees[0].displayName ?? "Unknown")
                  : `${assignees.length} assignees`}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
