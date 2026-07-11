"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export type StatusOption = {
  id: string;
  name: string;
  /** False when current, workflow-blocked, or globally disabled/busy. */
  selectable: boolean;
  /** Set only when workflow blocks this target (not for current/busy). */
  blockedReason?: string;
};

type TaskStatusPickerProps = {
  options: StatusOption[];
  value: string;
  disabled?: boolean;
  busy?: boolean;
  onChange: (columnId: string) => void;
  className?: string;
  id?: string;
};

/**
 * One-click status (column) picker for the task details panel.
 * Shows every board column as a chip; blocked options stay visible with a reason tooltip.
 */
export function TaskStatusPicker({
  options,
  value,
  disabled = false,
  busy = false,
  onChange,
  className,
  id,
}: TaskStatusPickerProps) {
  const reasonIdPrefix = useId();
  const globallyLocked = disabled || busy;

  return (
    <div
      id={id}
      role="listbox"
      aria-label="Task status"
      aria-disabled={globallyLocked}
      className={cn("flex flex-wrap gap-1.5", className)}
    >
      {options.map((option) => {
        const selected = option.id === value;
        const workflowBlocked = Boolean(option.blockedReason);
        const canSelect =
          !globallyLocked && option.selectable && !selected && !workflowBlocked;
        const reasonId = `${reasonIdPrefix}-${option.id}`;

        const chip = (
          <button
            type="button"
            role="option"
            aria-selected={selected}
            aria-disabled={!canSelect}
            aria-describedby={workflowBlocked ? reasonId : undefined}
            tabIndex={canSelect || selected || workflowBlocked ? 0 : -1}
            title={
              selected
                ? `Current status: ${option.name}`
                : workflowBlocked
                  ? option.blockedReason
                  : `Move to ${option.name}`
            }
            onClick={() => {
              if (!canSelect) return;
              onChange(option.id);
            }}
            className={cn(
              "rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
              selected
                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                : "border-border/70 bg-background text-foreground",
              canSelect && "hover:border-primary/40 hover:bg-primary/5",
              (!canSelect || workflowBlocked) &&
                !selected &&
                "cursor-not-allowed opacity-40",
              busy && selected && "opacity-80"
            )}
          >
            {option.name}
          </button>
        );

        if (!workflowBlocked || selected) {
          return <span key={option.id}>{chip}</span>;
        }

        return (
          <Tooltip key={option.id}>
            <TooltipTrigger asChild>
              <span className="inline-flex">{chip}</span>
            </TooltipTrigger>
            <TooltipContent side="top" id={reasonId}>
              {option.blockedReason}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
