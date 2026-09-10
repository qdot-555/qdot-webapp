"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";

export interface FormFieldProps {
  /** Unique identifier for the field */
  id: string;
  /** Label text */
  label: string;
  /** Whether the field is required */
  required?: boolean;
  /** Error message to display */
  error?: string;
  /** Hint text to display below the field */
  hint?: string;
  /** Whether the field has been touched/visited */
  touched?: boolean;
  /** Whether to show success state when valid and touched */
  showSuccess?: boolean;
  /** The input/control element */
  children: React.ReactNode;
  /** Additional class for the container */
  className?: string;
  /** Whether the field is disabled */
  disabled?: boolean;
}

export function FormField({
  id,
  label,
  required = false,
  error,
  hint,
  touched = false,
  showSuccess = false,
  children,
  className,
  disabled = false,
}: FormFieldProps) {
  const showError = error && touched;
  const showSuccessState = showSuccess && touched && !error;
  
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  
  // Build aria-describedby value
  const describedBy = [
    showError ? errorId : null,
    hint ? hintId : null,
  ]
    .filter(Boolean)
    .join(" ") || undefined;

  return (
    <div className={cn("space-y-2", className)} data-disabled={disabled}>
      {/* Label */}
      <Label
        htmlFor={id}
        className={cn(
          "flex items-center gap-1",
          disabled && "opacity-50"
        )}
      >
        {label}
        {required && (
          <>
            <span className="text-destructive" aria-hidden="true">*</span>
            <span className="sr-only">(required)</span>
          </>
        )}
        {/* Success indicator */}
        {showSuccessState && (
          <CheckCircle2
            className="h-3.5 w-3.5 text-green-600 dark:text-green-400 ml-1"
            aria-label="Valid"
          />
        )}
      </Label>

      {/* Input slot with cloned props */}
      {React.Children.map(children, (child) => {
        if (React.isValidElement(child)) {
          return React.cloneElement(child as React.ReactElement<{
            id?: string;
            "aria-invalid"?: boolean;
            "aria-describedby"?: string;
            "aria-required"?: boolean;
            className?: string;
          }>, {
            id,
            "aria-invalid": showError ? true : undefined,
            "aria-describedby": describedBy,
            "aria-required": required,
            className: cn(
              (child.props as { className?: string }).className,
              showError && "border-destructive focus-visible:ring-destructive/50",
              showSuccessState && "border-green-500 focus-visible:ring-green-500/50"
            ),
          });
        }
        return child;
      })}

      {/* Error message */}
      {showError && (
        <p
          id={errorId}
          role="alert"
          className="text-xs text-destructive flex items-center gap-1"
        >
          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {/* Hint text (shown when no error) */}
      {hint && !showError && (
        <p
          id={hintId}
          className="text-xs text-muted-foreground"
        >
          {hint}
        </p>
      )}
    </div>
  );
}

