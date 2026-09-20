"use client";

/**
 * Shared Messages chrome — TaskPilot tokens only (no hsl() wrappers).
 * Kind colors are tuned for contrast on both light and dark surfaces.
 */

import type { ReactNode } from "react";
import {
  Headphones,
  MessageCircle,
  Search,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { ChatKind } from "@/lib/chat/types";

export function safePhotoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^https?:\/\/.+/.test(url) ? url : null;
}

export function initials(name: string | null | undefined, fallback = "?"): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback.slice(0, 1).toUpperCase();
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

export function avatarTone(kind: ChatKind | "person"): string {
  if (kind === "customer") {
    return "bg-amber-500/20 text-amber-800 dark:text-amber-100";
  }
  if (kind === "group") {
    return "bg-violet-500/20 text-violet-800 dark:text-violet-100";
  }
  if (kind === "dm") {
    return "bg-emerald-500/20 text-emerald-800 dark:text-emerald-100";
  }
  return "bg-primary/15 text-primary";
}

export function kindMeta(kind: ChatKind): {
  label: string;
  className: string;
  Icon: LucideIcon;
} {
  if (kind === "customer") {
    return {
      label: "Customer",
      className:
        "bg-amber-500/20 text-amber-900 dark:bg-amber-400/20 dark:text-amber-100",
      Icon: Headphones,
    };
  }
  if (kind === "group") {
    return {
      label: "Group",
      className:
        "bg-violet-500/20 text-violet-900 dark:bg-violet-400/20 dark:text-violet-100",
      Icon: UsersRound,
    };
  }
  return {
    label: "Internal",
    className:
      "bg-emerald-500/20 text-emerald-900 dark:bg-emerald-400/20 dark:text-emerald-100",
    Icon: Users,
  };
}

export const FIELD_CLASS =
  "rounded-xl border border-border bg-background text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40";

export const ROW_CLASS =
  "flex w-full items-center gap-3 border-b border-border px-3 py-2.5 text-left text-foreground transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-60";

export function ChatAvatar({
  label,
  tone,
  src,
  size = "md",
}: {
  label: string;
  tone: string;
  src?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const photo = safePhotoUrl(src);
  return (
    <Avatar
      className={cn(
        "shrink-0 ring-1 ring-border/80",
        size === "sm" && "h-8 w-8",
        size === "md" && "h-10 w-10",
        size === "lg" && "h-11 w-11"
      )}
      aria-hidden
    >
      {photo ? <AvatarImage src={photo} alt="" /> : null}
      <AvatarFallback
        className={cn(
          "font-semibold",
          tone,
          size === "sm" && "text-[10px]",
          size === "md" && "text-xs",
          size === "lg" && "text-sm"
        )}
      >
        {label}
      </AvatarFallback>
    </Avatar>
  );
}

export function KindBadge({ kind }: { kind: ChatKind }) {
  const meta = kindMeta(kind);
  const Icon = meta.Icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
        meta.className
      )}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {meta.label}
    </span>
  );
}

export function ChatSearchField({
  id,
  value,
  onChange,
  placeholder,
  label,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <div className="px-3 pt-3 pb-2">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div
        className={cn(
          "flex items-center gap-2 px-3 py-2 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/40",
          FIELD_CLASS,
          "focus-visible:ring-0"
        )}
      >
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
      </div>
    </div>
  );
}

export function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        active
          ? "bg-primary/15 text-primary ring-1 ring-primary/30"
          : "bg-muted text-foreground/80 hover:bg-accent hover:text-accent-foreground"
      )}
    >
      {children}
    </button>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="sticky top-0 z-[1] bg-card px-4 py-1.5 text-xs font-medium text-muted-foreground">
      {children}
    </p>
  );
}

export function ChatEmptyState({
  title,
  body,
  icon = MessageCircle,
}: {
  title: string;
  body: string;
  icon?: LucideIcon;
}) {
  const Icon = icon;
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Icon className="h-6 w-6" aria-hidden />
      </span>
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-xs leading-relaxed text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

export function ThreadListSkeleton() {
  return (
    <div className="space-y-1 p-2" aria-busy="true" aria-label="Loading chats">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-3 px-2 py-3">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function UnreadDot() {
  return (
    <span
      className="ml-auto h-2.5 w-2.5 shrink-0 rounded-full bg-primary"
      aria-label="Unread"
    />
  );
}
