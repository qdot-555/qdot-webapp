"use client";

import * as React from "react";
import { AlertCircle, AlertTriangle, XCircle, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export type FormErrorVariant = "error" | "warning" | "info";

export interface FormErrorProps {
  /** The error message to display */
  message: string | null | undefined;
  /** The variant/severity of the error */
  variant?: FormErrorVariant;
  /** Additional class for the container */
  className?: string;
  /** Whether to show the error (defaults to true when message is provided) */
  show?: boolean;
  /** Title for the error (optional) */
  title?: string;
  /** Whether to use compact styling */
  compact?: boolean;
}

const variantStyles: Record<FormErrorVariant, { container: string; icon: string; IconComponent: typeof AlertCircle }> = {
  error: {
    container: "bg-destructive/10 border-destructive/30 text-destructive",
    icon: "text-destructive",
    IconComponent: XCircle,
  },
  warning: {
    container: "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-200",
    icon: "text-amber-600 dark:text-amber-400",
    IconComponent: AlertTriangle,
  },
  info: {
    container: "bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-200",
    icon: "text-blue-600 dark:text-blue-400",
    IconComponent: Info,
  },
};

/**
 * FormError - A reusable component for displaying API/form errors inline
 * 
 * Use this component in forms and dialogs to show error messages from API calls
 * in a user-friendly way, rather than relying solely on toast notifications.
 * 
 * @example
 * ```tsx
 * const [error, setError] = useState<string | null>(null);
 * 
 * const handleSubmit = async () => {
 *   try {
 *     await mutateAsync(data);
 *     setError(null);
 *   } catch (err) {
 *     setError(err instanceof Error ? err.message : "An error occurred");
 *   }
 * };
 * 
 * return (
 *   <form>
 *     <FormError message={error} />
 *     {/- rest of form -/}
 *   </form>
 * );
 * ```
 */
export function FormError({
  message,
  variant = "error",
  className,
  show,
  title,
  compact = false,
}: FormErrorProps) {
  // Don't render if no message or explicitly hidden
  if (!message || show === false) {
    return null;
  }

  const styles = variantStyles[variant];
  const Icon = styles.IconComponent;

  if (compact) {
    return (
      <p
        role="alert"
        className={cn(
          "text-sm flex items-center gap-1.5",
          styles.icon.replace("text-", ""),
          variant === "error" && "text-destructive",
          variant === "warning" && "text-amber-600 dark:text-amber-400",
          variant === "info" && "text-blue-600 dark:text-blue-400",
          className
        )}
      >
        <Icon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
        <span>{message}</span>
      </p>
    );
  }

  return (
    <div
      role="alert"
      className={cn(
        "rounded-lg border p-3 text-sm",
        styles.container,
        className
      )}
    >
      <div className="flex items-start gap-2.5">
        <Icon
          className={cn("h-4 w-4 flex-shrink-0 mt-0.5", styles.icon)}
          aria-hidden="true"
        />
        <div className="flex-1 min-w-0">
          {title && (
            <p className="font-medium mb-0.5">{title}</p>
          )}
          <p className={title ? "text-sm opacity-90" : ""}>{message}</p>
        </div>
      </div>
    </div>
  );
}

export default FormError;

