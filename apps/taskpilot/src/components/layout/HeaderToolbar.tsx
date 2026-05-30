"use client";

import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shared icon-button styling for navbar utilities (notifications, apps, etc.). */
export function HeaderIconButton({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(
        "h-9 w-9 shrink-0 rounded-md text-muted-foreground",
        "hover:bg-background/90 hover:text-foreground",
        "data-[state=open]:bg-background data-[state=open]:text-foreground data-[state=open]:shadow-sm",
        className
      )}
      {...props}
    />
  );
}

/** Groups navbar icon actions in a subtle pill tray. */
export function HeaderToolbarGroup({
  children,
  className,
  "aria-label": ariaLabel = "Toolbar",
}: {
  children: ReactNode;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "flex items-center gap-0.5 rounded-lg border border-border/70 bg-muted/40 p-0.5 shadow-sm",
        className
      )}
    >
      {children}
    </div>
  );
}
