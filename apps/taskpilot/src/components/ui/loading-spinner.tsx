"use client";

import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const sizeClasses = {
  sm: "h-4 w-4",
  md: "h-6 w-6",
  lg: "h-8 w-8",
} as const;

interface LoadingSpinnerProps {
  /** Size variant */
  size?: keyof typeof sizeClasses;
  /** Additional class names */
  className?: string;
}

/**
 * Reusable loading spinner used across the application for async actions.
 * Uses Loader2 icon with consistent animate-spin styling.
 */
export function LoadingSpinner({ size = "md", className }: LoadingSpinnerProps) {
  return (
    <Loader2
      className={cn(sizeClasses[size], "animate-spin shrink-0", className)}
      aria-hidden
    />
  );
}
