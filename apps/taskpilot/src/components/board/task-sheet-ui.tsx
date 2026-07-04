"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { PRIORITY_DOT, PRIORITY_LABELS, PRIORITY_PILL, priorityKey } from "@/lib/task-priority-styles";

export function TaskSheetSectionLabel({ children }: { children: ReactNode }) {
  return (
    <h3 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
      {children}
    </h3>
  );
}

/** Compact section heading for the task sheet property rail. */
export function RailSectionHeading({ children }: { children: ReactNode }) {
  return (
    <h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </h4>
  );
}

export function PropertyRow({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(5.25rem,6.5rem)_1fr] items-start gap-x-3 gap-y-1 border-b border-border/35 py-2.5 last:border-b-0",
        className
      )}
    >
      <span className="pt-2 text-xs text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function PriorityChip({ priority }: { priority?: string | null }) {
  const key = priorityKey(priority);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium capitalize",
        PRIORITY_PILL[key]
      )}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", PRIORITY_DOT[key])} aria-hidden />
      {PRIORITY_LABELS[key] ?? key}
    </span>
  );
}

export function StatusChip({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
      {label}
    </span>
  );
}

/** Compact field control used in the property rail. */
export const propertyFieldClass =
  "h-9 w-full border-0 bg-muted/50 shadow-none focus-visible:ring-1";

export const taskSheetTabsListClass =
  "h-auto w-full justify-start gap-0 rounded-none border-b border-border/60 bg-transparent p-0";

export const taskSheetTabTriggerClass =
  "rounded-none border-b-2 border-transparent bg-transparent px-4 pb-2.5 pt-2 text-muted-foreground shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none";
