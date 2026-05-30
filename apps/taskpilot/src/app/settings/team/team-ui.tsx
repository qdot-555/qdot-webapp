"use client";

import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Scrollable dialog shell for tall team forms */
export const teamDialogContentClass =
  "flex max-h-[min(90vh,720px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg";

export function TeamDialogBody({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-5", className)}>
      {children}
    </div>
  );
}

/** Icon + title header used across team dialogs */
export function TeamDialogHeader({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: React.ReactNode;
}) {
  return (
    <DialogHeader className="shrink-0 space-y-2 border-b border-border/60 px-6 pb-4 pt-6 text-left">
      <DialogTitle className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
          <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
        </span>
        {title}
      </DialogTitle>
      <DialogDescription className="text-sm leading-relaxed">{description}</DialogDescription>
    </DialogHeader>
  );
}

export function TeamDialogFooter({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <DialogFooter
      className={cn(
        "shrink-0 gap-2 border-t border-border/60 bg-muted/20 px-6 py-4 sm:justify-end",
        className
      )}
    >
      {children}
    </DialogFooter>
  );
}

/** Collapsible filter strip below the members toolbar */
export function TeamFilterPanel({
  title = "Filter members",
  onClose,
  children,
}: {
  title?: string;
  onClose?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border/80 bg-card/40">
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5">
        <p className="text-sm font-medium">{title}</p>
        {onClose ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-muted-foreground"
            onClick={onClose}
          >
            Hide
          </Button>
        ) : null}
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

/** Flat content section (replaces nested cards on team pages) */
export function TeamSection({
  title,
  description,
  action,
  children,
  className,
  variant = "default",
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  variant?: "default" | "danger";
}) {
  return (
    <section
      className={cn(
        "rounded-xl border bg-card/40 p-5 sm:p-6",
        variant === "danger" ? "border-destructive/30 bg-destructive/[0.02]" : "border-border/80",
        className
      )}
    >
      {title ? (
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h3
              className={cn(
                "text-base font-semibold tracking-tight",
                variant === "danger" && "text-destructive"
              )}
            >
              {title}
            </h3>
            {description ? (
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function TeamEmptyState({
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
    <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-6 py-12 text-center sm:px-10">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Icon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
      </div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">{description}</p>
      {action ? <div className="mt-6 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function TeamToolbar({
  children,
  meta,
  actions,
}: {
  children: React.ReactNode;
  meta?: React.ReactNode;
  /** Primary actions aligned to the right (e.g. Invite member) */
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-card/40 p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {children}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {meta ? (
        <p className="border-t border-border/60 pt-3 text-sm text-muted-foreground">{meta}</p>
      ) : null}
    </div>
  );
}

export function TeamListRow({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border/80 bg-card transition-colors hover:border-primary/20 hover:bg-accent/20",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CopyLinkField({
  value,
  onCopy,
  copied,
  copiedLabel = "Copied",
  copyLabel = "Copy",
}: {
  value: string;
  onCopy: () => void;
  copied: boolean;
  copiedLabel?: string;
  copyLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center rounded-lg border bg-muted/40 px-3 py-2.5">
        <input
          type="text"
          value={value}
          readOnly
          aria-label="Shareable link"
          className="min-w-0 flex-1 truncate bg-transparent font-mono text-sm text-muted-foreground outline-none"
        />
      </div>
      <Button
        type="button"
        size="sm"
        variant={copied ? "default" : "outline"}
        onClick={onCopy}
        className="shrink-0 sm:min-w-[7rem]"
      >
        {copied ? copiedLabel : copyLabel}
      </Button>
    </div>
  );
}

/** Compact org switch link block (invitations + settings) */
export function TeamOrgLinkCard({
  title = "Organization switch link",
  description = "Share with existing members so they can switch to this organization quickly.",
  value,
  onCopy,
  copied,
}: {
  title?: string;
  description?: string;
  value: string;
  onCopy: () => void;
  copied: boolean;
}) {
  return (
    <div className="rounded-xl border border-border/80 bg-card/40 p-4 sm:p-5">
      <p className="text-sm font-medium">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      <div className="mt-3">
        <CopyLinkField value={value} onCopy={onCopy} copied={copied} copyLabel="Copy link" />
      </div>
    </div>
  );
}
