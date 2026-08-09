"use client";

import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { fadeInUp, fadeInScale, pageTransition } from "@/lib/animations";

interface InviteShellProps {
  children: ReactNode;
  className?: string;
  /** Animation variant for the content container */
  variant?: "page" | "up" | "scale";
}

const variants = {
  page: pageTransition,
  up: fadeInUp,
  scale: fadeInScale,
};

/**
 * Shared full-page shell for invitation landing screens.
 */
export function InviteShell({
  children,
  className,
  variant = "page",
}: InviteShellProps) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary/5 via-background to-muted/30 p-4">
      <motion.div
        variants={variants[variant]}
        initial="hidden"
        animate="visible"
        className={cn("w-full max-w-md", className)}
      >
        {children}
      </motion.div>
    </div>
  );
}

interface InviteStatusIconProps {
  icon: ReactNode;
  tone?: "primary" | "success" | "warning" | "danger" | "muted";
  className?: string;
}

const toneClasses: Record<NonNullable<InviteStatusIconProps["tone"]>, string> = {
  primary: "bg-primary/10 text-primary",
  success: "bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400",
  warning: "bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400",
  danger: "bg-destructive/10 text-destructive",
  muted: "bg-muted text-muted-foreground",
};

export function InviteStatusIcon({
  icon,
  tone = "primary",
  className,
}: InviteStatusIconProps) {
  return (
    <div
      className={cn(
        "mb-6 mx-auto flex h-16 w-16 items-center justify-center rounded-full",
        toneClasses[tone],
        className
      )}
    >
      {icon}
    </div>
  );
}
