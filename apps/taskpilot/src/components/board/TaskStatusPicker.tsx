"use client";

import { cn } from "@/lib/utils";

type ColumnOption = { id: string; name: string };

type TaskStatusPickerProps = {
  columns: ColumnOption[];
  value: string;
  disabled?: boolean;
  busy?: boolean;
  onChange: (columnId: string) => void;
  className?: string;
  id?: string;
};

/**
 * One-click status (column) picker for the task details panel.
 * Shows every board column as a chip; the active status is highlighted.
 */
export function TaskStatusPicker({
  columns,
  value,
  disabled = false,
  busy = false,
  onChange,
  className,
  id,
}: TaskStatusPickerProps) {
  return (
    <div
      id={id}
      role="listbox"
      aria-label="Task status"
      aria-disabled={disabled || busy}
      className={cn("flex flex-wrap gap-1.5", className)}
    >
      {columns.map((column) => {
        const selected = column.id === value;
        const isDisabled = disabled || busy;

        return (
          <button
            key={column.id}
            type="button"
            role="option"
            aria-selected={selected}
            disabled={isDisabled}
            title={selected ? `Current status: ${column.name}` : `Move to ${column.name}`}
            onClick={() => {
              if (selected || isDisabled) return;
              onChange(column.id);
            }}
            className={cn(
              "rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
              selected
                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                : "border-border/70 bg-background text-foreground hover:border-primary/40 hover:bg-primary/5",
              isDisabled && !selected && "cursor-not-allowed opacity-40",
              busy && selected && "opacity-80"
            )}
          >
            {column.name}
          </button>
        );
      })}
    </div>
  );
}
