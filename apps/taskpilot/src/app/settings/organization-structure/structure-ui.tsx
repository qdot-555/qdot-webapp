"use client";

import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export function StructureToolbar({
  children,
  actions,
}: {
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-card/40 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        {children}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StructurePanel({
  title,
  description,
  action,
  children,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-border/80 bg-card/40">
      {title ? (
        <div className="flex items-start justify-between gap-3 border-b border-border/60 px-4 py-3 sm:px-5">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">{title}</h3>
            {description ? (
              <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      <div className="p-3 sm:p-4">{children}</div>
    </section>
  );
}

export function StructureListRow({
  children,
  className,
  depth = 0,
}: {
  children: React.ReactNode;
  className?: string;
  depth?: number;
}) {
  return (
    <div
      className={cn(
        "group rounded-lg border border-border/80 bg-background transition-colors hover:border-primary/25 hover:bg-accent/15",
        className
      )}
      style={depth > 0 ? { marginLeft: `${depth * 1.25}rem` } : undefined}
    >
      {children}
    </div>
  );
}

export function StructureEmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-6 py-14 text-center sm:px-10">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
      </div>
      <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{description}</p>
      {action ? <div className="mt-6 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function StructureTypeChip({
  label,
  count,
  active,
  onClick,
  icon: Icon,
  iconClassName,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  icon: LucideIcon;
  iconClassName?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
        active
          ? "border-primary/40 bg-primary/10 text-primary"
          : "border-border/80 bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
      )}
    >
      <Icon className={cn("h-3.5 w-3.5", iconClassName)} aria-hidden="true" />
      {label}
      <span
        className={cn(
          "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
          active ? "bg-primary/15" : "bg-muted"
        )}
      >
        {count}
      </span>
    </button>
  );
}
