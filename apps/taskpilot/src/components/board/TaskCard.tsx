"use client";

import { useEffect, useRef } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { RichTextContent } from "@/components/richtext/RichTextContent";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  ChevronDown,
  Handshake,
  KeyRound,
  MessageSquare,
  Repeat,
} from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { formatDueDateOnCard } from "@/lib/due-date-display";
import { formatDurationShort } from "@/lib/worklog/utils";
import type { TaskCustomerDTO, TaskDTO } from "./board-types";
import {
  PRIORITY_DOT,
  PRIORITY_LABELS,
  PRIORITY_PILL,
  priorityKey,
  showPriorityOnCard,
} from "@/lib/task-priority-styles";
import { cn } from "@/lib/utils";
import { collaborationCardLabel } from "@/lib/tasks/collaboration-card-label";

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
  const fillPercent = hasEstimate
    ? Math.min(ratio, 1) * 100
    : loggedMinutes > 0
      ? 100
      : 0;
  const overByMinutes = over
    ? loggedMinutes - (originalEstimateMinutes as number)
    : 0;

  const barColor = over ? "bg-destructive/70" : "bg-muted-foreground/45";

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
        className="relative h-0.5 w-full overflow-hidden rounded-full bg-muted"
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
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
        <span className={over ? "font-normal text-destructive/80" : undefined}>
          {summaryText}
        </span>
        {over ? (
          <span className="font-normal text-destructive/80">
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
  suppressHydrationWarning,
}: {
  readonly children: React.ReactNode;
  readonly className?: string;
  readonly title?: string;
  readonly suppressHydrationWarning?: boolean;
}) {
  return (
    <span
      title={title}
      suppressHydrationWarning={suppressHydrationWarning}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-none",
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
  onOpenCustomerCredentials,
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
  /** Opens the quick credentials modal for this task's customer(s). */
  readonly onOpenCustomerCredentials?: (
    customers: TaskCustomerDTO[],
    initialCustomerId: string,
    taskTitle?: string
  ) => void;
}) {
  const {
    id,
    title,
    priority,
    assignees,
    collaborators,
    dueDate,
    recurrenceType,
    recurrenceTemplateId,
    customers,
    description,
    originalEstimateMinutes,
    loggedMinutes,
    worklogCount,
    conversationMessageCount,
    isEscalated,
    isEscalationRecipient,
    escalationUrgency,
    collaborationSummary,
  } = task;
  const collaborationLabel = collaborationSummary ? collaborationCardLabel(collaborationSummary) : null;
  const loggedMinutesValue = loggedMinutes ?? 0;
  const worklogCountValue = worklogCount ?? 0;
  const conversationCountValue = conversationMessageCount ?? 0;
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
  const showPriority = showPriorityOnCard(priority);
  const priorityDot = PRIORITY_DOT[pKey];
  const priorityPill = PRIORITY_PILL[pKey];
  const priorityLabel = PRIORITY_LABELS[pKey];
  const priorityLabelShort = priorityLabel === "Medium" ? "Med" : priorityLabel;
  const dueDisplay = formatDueDateOnCard(dueDate);
  const isOverdue = dueDisplay?.overdueDays != null;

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
  const credentialsShortcutLabel =
    taskCustomers.length === 1
      ? `Open ${firstCustomerName} credentials`
      : `Open customer credentials (${taskCustomers.length})`;

  const handleOpenCredentials = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (!onOpenCustomerCredentials || taskCustomers.length === 0) return;
    onOpenCustomerCredentials(taskCustomers, taskCustomers[0].id, title);
  };

  const renderCredentialsButton = (sizeClass = "h-4 w-4") =>
    onOpenCustomerCredentials && taskCustomers.length > 0 ? (
      <button
        type="button"
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded text-muted-foreground transition-colors",
          "hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          sizeClass
        )}
        title={credentialsShortcutLabel}
        aria-label={credentialsShortcutLabel}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={handleOpenCredentials}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            handleOpenCredentials(e);
          } else {
            e.stopPropagation();
          }
        }}
      >
        <KeyRound className="h-3 w-3" aria-hidden />
      </button>
    ) : null;

  const hasCompactMeta =
    isEscalated ||
    showPriority ||
    Boolean(customerDisplayLabel) ||
    conversationCountValue > 0 ||
    Boolean(collaborationSummary) ||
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
        "group/card relative mb-1.5 overflow-hidden rounded-lg border border-border text-left text-sm",
        "bg-card shadow-none",
        "transition-[box-shadow,border-color,transform] duration-200 ease-out",
        "hover:border-border hover:shadow-sm",
        isEscalated && "border-l-4 border-l-rose-500 bg-rose-500/[0.04] dark:bg-rose-500/[0.08] ring-1 ring-rose-500/25 shadow-[0_1px_8px_rgba(244,63,94,0.12)]",
        !isEscalated && isOverdue && "border-l-2 border-l-destructive/50",
        isDragging && "z-10 shadow-sm",
        isMoveSaving && "pointer-events-none",
        dragEnabled && "cursor-grab touch-none select-none active:cursor-grabbing",
        onClick &&
          !dragEnabled &&
          "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        dragEnabled &&
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        expanded && "border-border shadow-sm"
      )}
    >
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
                expanded ? "line-clamp-4" : "line-clamp-2",
                task.completedAt && "text-muted-foreground line-through"
              )}
            >
              {title}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              {isEscalated ? (
                <span
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase shadow-2xs shrink-0 bg-rose-600 text-white dark:bg-rose-500 dark:text-white ring-1 ring-rose-600/40"
                  title={`This task has been escalated to you (${escalationUrgency || "urgent"})`}
                >
                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
                  <span>Escalated to you</span>
                </span>
              ) : null}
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
                    expanded && "opacity-100 bg-muted text-foreground"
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
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              {isEscalated ? (
                <span
                  className="inline-flex items-center gap-1 font-semibold tabular-nums text-rose-600 dark:text-rose-400"
                  title={`Urgency: ${escalationUrgency || "urgent"}`}
                >
                  <span className="relative flex h-1.5 w-1.5 shrink-0">
                    <span className="absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping bg-rose-400" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-rose-500" />
                  </span>
                  <span>Escalated to you</span>
                </span>
              ) : null}
              {showPriority ? (
                <span
                  className="inline-flex items-center gap-1"
                  title={`Priority: ${priorityLabelShort}`}
                >
                  <span
                    className={cn("h-1.5 w-1.5 shrink-0 rounded-full", priorityDot)}
                    aria-hidden
                  />
                  <span className="sr-only">{priorityLabelShort}</span>
                </span>
              ) : null}
              {customerDisplayLabel ? (
                <span className="inline-flex min-w-0 max-w-[160px] items-center gap-0.5">
                  <span className="min-w-0 truncate" title={customerTitle}>
                    {customerDisplayLabel}
                  </span>
                  {renderCredentialsButton("h-4 w-4")}
                </span>
              ) : null}
              {conversationCountValue > 0 ? (
                <span
                  className="inline-flex shrink-0 items-center gap-0.5 tabular-nums"
                  title={`${conversationCountValue} ${conversationCountValue === 1 ? "message" : "messages"}`}
                >
                  <MessageSquare className="h-3 w-3" aria-hidden />
                  <span>{conversationCountValue}</span>
                </span>
              ) : null}
              {collaborationSummary && collaborationLabel ? (
                <span className="inline-flex shrink-0 items-center gap-0.5 tabular-nums" title={collaborationLabel.title}>
                  <Handshake className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden />
                  <span data-testid="card-collaborations">
                    {collaborationSummary.running}
                    {collaborationLabel.state ? (
                      <span className={cn(collaborationSummary.waiting ? "text-amber-700 dark:text-amber-400" : undefined)}>
                        {" "}· {collaborationLabel.state}
                      </span>
                    ) : null}
                  </span>
                </span>
              ) : null}
              {dueDisplay ? (
                <span
                  className={cn(
                    "tabular-nums font-normal",
                    dueDisplay.overdueDays != null && "text-destructive/80"
                  )}
                  title={dueDisplay.ariaLabel}
                  suppressHydrationWarning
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
                {isEscalated ? (
                  <MetaChip
                    title="Escalated to you"
                    className="font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300 ring-rose-500/30"
                  >
                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
                    <span>
                      Escalated to you
                      {escalationUrgency ? ` · ${escalationUrgency.toUpperCase()}` : ""}
                    </span>
                  </MetaChip>
                ) : null}
                {showPriority || priority ? (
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
                  <span className="inline-flex min-w-0 max-w-[205px] items-center gap-1">
                    <MetaChip title={customerTitle} className="min-w-0 max-w-[180px]">
                      <Building2 className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
                      <span className="truncate">{customerDisplayLabel}</span>
                    </MetaChip>
                    {renderCredentialsButton("h-5 w-5 rounded-md ring-1 ring-inset ring-border/50 bg-muted/70")}
                  </span>
                ) : null}
                {dueDisplay ? (
                  <MetaChip
                    title={dueDisplay.ariaLabel}
                    className={
                      dueDisplay.overdueDays != null
                        ? "bg-destructive/10 text-destructive/80 ring-destructive/15"
                        : undefined
                    }
                    suppressHydrationWarning
                  >
                    <CalendarDays className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
                    <span className="tabular-nums font-normal" suppressHydrationWarning>
                      {dueDisplay.dateShort}
                      {dueDisplay.overdueDays != null
                        ? ` · ${dueDisplay.overdueDays === 1 ? "1d late" : `${dueDisplay.overdueDays}d late`}`
                        : ""}
                    </span>
                  </MetaChip>
                ) : null}
                {conversationCountValue > 0 ? (
                  <MetaChip
                    title={`${conversationCountValue} ${conversationCountValue === 1 ? "message" : "messages"}`}
                  >
                    <MessageSquare className="h-3 w-3 shrink-0 opacity-70" aria-hidden />
                    <span className="tabular-nums">{conversationCountValue}</span>
                  </MetaChip>
                ) : null}
                {collaborationSummary && collaborationLabel ? (
                  <MetaChip title={collaborationLabel.title}>
                    <Handshake className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                    <span className="tabular-nums" data-testid="card-collaborations">
                      {collaborationSummary.running}
                      {collaborationLabel.state ? (
                        <span className={cn(collaborationSummary.waiting ? "text-amber-700 dark:text-amber-400" : undefined)}>
                          {" "}· {collaborationLabel.state}
                        </span>
                      ) : null}
                    </span>
                  </MetaChip>
                ) : null}
              </div>

              {hasDescription ? (
                <div className="relative overflow-hidden rounded-md bg-muted/40 ring-1 ring-inset ring-border/40">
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
              className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground"
              title={assignees.map((a) => a.displayName ?? "Unknown").join(", ")}
            >
              <div className="flex shrink-0 -space-x-1.5">
                {assignees.slice(0, 3).map((a) => (
                  <Avatar
                    key={a.userId}
                    className="h-5 w-5 ring-1 ring-border ring-offset-0"
                  >
                    <AvatarImage src={a.avatarUrl ?? undefined} />
                    <AvatarFallback className="text-[9px]">
                      {(a.displayName ?? "?").slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                ))}
                {assignees.length > 3 ? (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[9px] font-medium ring-1 ring-border">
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

          {collaborators && collaborators.length > 0 ? (() => {
            const assigneeIds = new Set((assignees ?? []).map((a) => a.userId));
            const distinctCollabs = collaborators.filter((c) => !assigneeIds.has(c.userId));
            if (distinctCollabs.length === 0) return null;

            return (
              <div
                className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground"
                title={`Collaborator: ${distinctCollabs.map((c) => c.displayName ?? "Unknown").join(", ")}`}
              >
                <div className="flex shrink-0 -space-x-1.5">
                  {distinctCollabs.slice(0, 2).map((c) => (
                    <Avatar
                      key={c.userId}
                      className="h-5 w-5 ring-1 ring-amber-500/40 ring-offset-0"
                    >
                      <AvatarImage src={c.avatarUrl ?? undefined} />
                      <AvatarFallback className="text-[9px] bg-amber-500/10 text-amber-700 dark:text-amber-400 font-medium">
                        {(c.displayName ?? "?").slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                  ))}
                  {distinctCollabs.length > 2 ? (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 text-[9px] font-medium ring-1 ring-amber-500/30">
                      +{distinctCollabs.length - 2}
                    </span>
                  ) : null}
                </div>
                <span className="truncate text-amber-700 dark:text-amber-400 font-medium">
                  {distinctCollabs.length === 1
                    ? (distinctCollabs[0].displayName ?? "Collaborator")
                    : `${distinctCollabs.length} collabs`}
                </span>
              </div>
            );
          })() : null}

          {task.delegationLabel ? (
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground/80 pt-0.5">
              <Building2 className="h-3 w-3 shrink-0 text-muted-foreground/60" />
              <span className="truncate">{task.delegationLabel}</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
