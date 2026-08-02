"use client";

import {
  forwardRef,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { PRIORITY_DOT, PRIORITY_LABELS, PRIORITY_PILL, priorityKey } from "@/lib/task-priority-styles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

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

type EditableTaskTitleProps = Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "type"> & {
  /** Shown above the field when true (create flow). */
  showLabel?: boolean;
  className?: string;
  errorMessage?: string;
};

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (!ref) return;
  if (typeof ref === "function") ref(value);
  else ref.current = value;
}

/**
 * Task title control with a clear edit affordance.
 * Idle: heading-like type + always-visible pencil. Focused: soft field chrome.
 */
export const EditableTaskTitle = forwardRef<HTMLInputElement, EditableTaskTitleProps>(
  function EditableTaskTitle(
    {
      id,
      showLabel = false,
      className,
      errorMessage,
      onFocus,
      onBlur,
      disabled,
      readOnly,
      ...inputProps
    },
    ref
  ) {
    const {
      value,
      defaultValue,
      placeholder,
      onChange,
      onInput,
      onFocus: inputOnFocus,
      onBlur: inputOnBlur,
      ...restInputProps
    } = inputProps;
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const localRef = useRef<HTMLInputElement | null>(null);
    const [focused, setFocused] = useState(false);
    const editable = !disabled && !readOnly;
    const placeholderText = String(placeholder ?? "");
    const resolvedValue = String(value ?? defaultValue ?? "");
    const sizeText = resolvedValue || placeholderText || " ";

    const setRefs = (el: HTMLInputElement | null) => {
      localRef.current = el;
      assignRef(ref, el);
    };

    const focusInput = () => {
      const el = localRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    };

    return (
      <div className={cn("space-y-1.5", className)}>
        {showLabel ? (
          <label htmlFor={inputId} className="block">
            <TaskSheetSectionLabel>Title</TaskSheetSectionLabel>
          </label>
        ) : null}
        <div
          className={cn(
            "group/title inline-flex max-w-full items-start gap-0.5 rounded-md transition-colors",
            editable && !focused && "hover:bg-muted/45",
            focused && "bg-muted/55 ring-1 ring-ring/40"
          )}
        >
          <div className="relative min-w-0 max-w-full">
            {/* Mirror text so the input shrinks to content and the pencil hugs the title. */}
            <span
              aria-hidden
              className="invisible block max-w-full truncate whitespace-pre px-2 py-1.5 text-xl font-semibold leading-snug tracking-tight"
            >
              {sizeText}
            </span>
            <Input
              id={inputId}
              type="text"
              ref={setRefs}
              disabled={disabled}
              readOnly={readOnly}
              aria-label={showLabel ? undefined : "Task title"}
              title={editable ? "Edit title" : undefined}
              value={value}
              defaultValue={defaultValue}
              placeholder={placeholder}
              className={cn(
                "absolute inset-0 h-full w-full min-w-0 border-0 bg-transparent px-2 py-1.5 text-xl font-semibold leading-snug tracking-tight shadow-none",
                "placeholder:text-muted-foreground/60",
                "focus-visible:ring-0",
                editable && "cursor-text"
              )}
              onFocus={(e) => {
                setFocused(true);
                onFocus?.(e);
                inputOnFocus?.(e);
              }}
              onBlur={(e) => {
                setFocused(false);
                onBlur?.(e);
                inputOnBlur?.(e);
              }}
              onChange={onChange}
              onInput={onInput}
              {...restInputProps}
            />
          </div>
          {editable ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              tabIndex={-1}
              className={cn(
                "mt-1 h-8 w-8 shrink-0 text-muted-foreground",
                "opacity-70 transition-opacity",
                "hover:bg-background/60 hover:text-foreground hover:opacity-100",
                "group-hover/title:opacity-100",
                focused && "opacity-100"
              )}
              aria-label="Edit title"
              onMouseDown={(e) => {
                // Keep focus transfer on the input (avoid blur flicker)
                e.preventDefault();
                focusInput();
              }}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden />
            </Button>
          ) : null}
        </div>
        {errorMessage ? <p className="px-2 text-xs text-red-500">{errorMessage}</p> : null}
      </div>
    );
  }
);
