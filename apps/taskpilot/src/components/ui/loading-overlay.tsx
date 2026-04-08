"use client";

import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { cn } from "@/lib/utils";

interface LoadingOverlayProps {
  /** Optional message to display below the spinner */
  message?: string;
  /** Size of the spinner */
  size?: "sm" | "md" | "lg";
  /** Additional class names for the container */
  className?: string;
}

/**
 * Inline loading overlay for content areas (forms, tables, etc.).
 * Shows a centered spinner with optional message.
 */
export function LoadingOverlay({ message, size = "md", className }: LoadingOverlayProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center py-8 gap-4",
        className
      )}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <LoadingSpinner size={size} className="text-muted-foreground" />
      {message && (
        <p className="text-sm text-muted-foreground">{message}</p>
      )}
    </div>
  );
}
