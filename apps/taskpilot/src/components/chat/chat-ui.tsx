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
import {
  CHAT_VIEW_LABEL,
  type ChatViewMode,
} from "@/lib/chat/view-mode";

export {
  CHAT_VIEW_LABEL,
  chatFrameClass,
  readChatViewMode,
  writeChatViewMode,
  type ChatViewMode,
} from "@/lib/chat/view-mode";

export function safePhotoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\/.+/.test(url)) return url;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  return null;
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
  "rounded-full border border-border/70 bg-background/80 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40";

export const ROW_CLASS =
  "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-foreground transition-colors hover:bg-accent/70 focus-visible:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-60";

export function ChatAvatar({
  label,
  tone,
  src,
  size = "md",
  online,
}: {
  label: string;
  tone: string;
  src?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  online?: boolean;
}) {
  const photo = safePhotoUrl(src);
  const dot =
    size === "xl" ? "h-3.5 w-3.5" : size === "lg" ? "h-3 w-3" : "h-2.5 w-2.5";
  return (
    <span className="relative inline-flex shrink-0">
      <Avatar
        className={cn(
          "ring-1 ring-border/80",
          size === "sm" && "h-8 w-8",
          size === "md" && "h-10 w-10",
          size === "lg" && "h-14 w-14",
          size === "xl" && "h-20 w-20"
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
            size === "lg" && "text-sm",
            size === "xl" && "text-lg"
          )}
        >
          {label}
        </AvatarFallback>
      </Avatar>
      {online ? (
        <span
          className={cn(
            "absolute bottom-0 right-0 rounded-full border-2 border-card bg-emerald-500",
            dot
          )}
          title="Active now"
        />
      ) : null}
    </span>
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
          ? "bg-primary text-primary-foreground shadow-sm"
          : "bg-muted/70 text-foreground/80 hover:bg-accent hover:text-accent-foreground"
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
      className="ml-auto h-2 w-2 shrink-0 rounded-full bg-primary"
      aria-label="Unread"
    />
  );
}

export function DatePill({ label }: { label: string }) {
  return (
    <div className="flex justify-center py-3">
      <span className="rounded-full bg-muted/80 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </span>
    </div>
  );
}

export function DestinationCard({
  icon: Icon,
  tone,
  title,
  badge,
  body,
  onClick,
}: {
  icon: LucideIcon;
  tone: string;
  title: string;
  badge: string;
  body: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        ROW_CLASS,
        "border border-border/60 bg-card px-4 py-3.5 shadow-sm"
      )}
    >
      <span
        className={cn(
          "flex h-11 w-11 items-center justify-center rounded-2xl",
          tone
        )}
      >
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 text-left">
        <div className="flex items-center gap-2">
          <p className="text-sm font-semibold">{title}</p>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            {badge}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">{body}</p>
      </div>
      <span className="text-muted-foreground" aria-hidden>
        ›
      </span>
    </button>
  );
}

const VIEW_MODES: ChatViewMode[] = ["compact", "expanded", "fullscreen"];

export function ViewModeSwitch({
  mode,
  onChange,
  labeled = false,
}: {
  mode: ChatViewMode;
  onChange: (mode: ChatViewMode) => void;
  labeled?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Chat view"
      className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-muted/70 p-0.5 text-muted-foreground"
    >
      {VIEW_MODES.map((id) => {
        const active = id === mode;
        const label = CHAT_VIEW_LABEL[id];
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            aria-label={`${label} view`}
            title={active ? `${label} view` : `Switch to ${label} view`}
            onClick={() => onChange(id)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md p-1 text-xs font-medium transition-all duration-150",
              labeled && "px-2 py-1",
              active
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-background/80 hover:text-foreground"
            )}
          >
            <ViewModeIcon mode={id} />
            {labeled ? (
              <span className="hidden sm:inline">
                {id === "fullscreen" ? "Full" : label}
              </span>
            ) : (
              <span className="sr-only">{label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function ViewModeIcon({ mode }: { mode: ChatViewMode }) {
  const common = {
    className: "h-3.5 w-3.5",
    fill: "none",
    stroke: "currentColor",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    strokeWidth: 2,
    viewBox: "0 0 24 24",
    "aria-hidden": true as const,
  };
  if (mode === "compact") {
    return (
      <svg {...common}>
        <rect height="18" rx="2" width="18" x="3" y="3" />
        <line x1="14" x2="14" y1="3" y2="21" />
      </svg>
    );
  }
  if (mode === "expanded") {
    return (
      <svg {...common}>
        <rect height="18" rx="2" width="18" x="3" y="3" />
        <line x1="9" x2="9" y1="3" y2="21" />
        <line x1="16" x2="16" y1="3" y2="21" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  );
}

export function ChatLoader({
  label,
  variant = "banner",
  onDismiss,
  className,
}: {
  label: string;
  variant?: "banner" | "pill" | "skeleton";
  onDismiss?: () => void;
  className?: string;
}) {
  if (variant === "skeleton") {
    return (
      <div className={cn("space-y-2", className)} aria-hidden>
        <div className="h-10 w-2/3 rounded-2xl bg-muted motion-safe:animate-pulse" />
        <div className="ml-auto h-10 w-1/2 rounded-2xl bg-muted motion-safe:animate-pulse" />
      </div>
    );
  }
  if (variant === "pill") {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-primary/30 bg-card/95 px-4 py-2 text-xs",
          className
        )}
      >
        <span>{label}</span>
      </div>
    );
  }
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center justify-between gap-2 border-b border-primary/20 bg-primary/10 px-3.5 py-1.5 text-[11px]",
        className
      )}
    >
      <span className="truncate font-medium">{label}</span>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 font-semibold text-primary underline-offset-2 hover:underline"
        >
          Hide
        </button>
      ) : null}
    </div>
  );
}
