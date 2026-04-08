"use client";

import { useDroppable } from "@dnd-kit/core";
import { Ban } from "lucide-react";

export function DroppableColumn({
  id,
  children,
  footer,
  footerClassName,
  isDropDisabled,
  sourceColumnName,
  targetColumnName,
}: {
  readonly id: string;
  readonly children: React.ReactNode;
  /** Rendered in document order after tasks inside the column scroll area (sits below the last card). */
  readonly footer?: React.ReactNode;
  /** Tailwind classes for footer strip (e.g. match column tint). */
  readonly footerClassName?: string;
  readonly isDropDisabled?: boolean;
  readonly sourceColumnName?: string;
  readonly targetColumnName?: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const showInvalid = isDropDisabled && isOver;
  const showDisabled = isDropDisabled && !isOver;
  return (
    <div
      ref={setNodeRef}
      title={isDropDisabled ? "Workflow does not allow moving tasks here" : undefined}
      className={`relative flex-1 min-h-0 flex flex-col overflow-hidden rounded-b-lg transition-colors duration-150 ${
        showInvalid
          ? "bg-muted/60 ring-2 ring-dashed ring-muted-foreground/40 cursor-not-allowed"
          : showDisabled
            ? "opacity-60 ring-2 ring-dashed ring-muted-foreground/40 cursor-not-allowed"
            : isOver
              ? "bg-primary/5 ring-1 ring-inset ring-primary/20"
              : ""
      }`}
    >
      {showInvalid && sourceColumnName && targetColumnName ? (
        <div
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-b-lg bg-muted/95 px-4 py-6 text-center"
          role="status"
          aria-live="polite"
        >
          <Ban className="h-8 w-8 shrink-0 text-muted-foreground" />
          <p className="text-sm font-medium">Cannot drop here</p>
          <p className="text-xs text-muted-foreground max-w-[200px]">
            Workflow does not allow moving tasks from <strong>{sourceColumnName}</strong> to{" "}
            <strong>{targetColumnName}</strong>.
          </p>
        </div>
      ) : null}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2">
        {children}
        {footer != null ? (
          <div
            className={`-mx-3 mt-2 border-t border-dashed border-border/60 px-3 pt-2 pb-1 ${footerClassName ?? "bg-background/95 dark:bg-slate-900/95 supports-[backdrop-filter]:backdrop-blur-sm"}`}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
