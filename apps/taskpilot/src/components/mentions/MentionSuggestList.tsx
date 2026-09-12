"use client";

import { useEffect, useRef } from "react";
import { Building2, CornerDownLeft, User } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import type { MentionSuggestion } from "@/components/mentions/types";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

type Group = {
  type: "member" | "customer";
  heading: string;
  items: MentionSuggestion[];
};

export function MentionSuggestList({
  members,
  customers,
  activeId,
  loading,
  query,
  onSelect,
  onHover,
}: {
  readonly members: MentionSuggestion[];
  readonly customers: MentionSuggestion[];
  readonly activeId: string | null;
  readonly loading: boolean;
  readonly query: string;
  readonly onSelect: (s: MentionSuggestion) => void;
  readonly onHover: (s: MentionSuggestion) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current?.querySelector<HTMLElement>(
      '[data-active="true"]'
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  const groups: Group[] = [
    { type: "member", heading: "Members", items: members },
    { type: "customer", heading: "Customers", items: customers },
  ];

  const total = members.length + customers.length;
  const trimmedQuery = query.trim();

  return (
    <div
      ref={containerRef}
      className="max-h-72 w-[min(20rem,calc(100vw-2rem))] overflow-y-auto overflow-x-hidden"
      role="listbox"
      aria-label="Mention suggestions"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-popover/95 px-2.5 py-2 backdrop-blur-sm">
        <div className="min-w-0 text-xs text-muted-foreground">
          {trimmedQuery ? (
            <span className="block truncate">
              Matching{" "}
              <span className="font-medium text-foreground">
                &ldquo;{trimmedQuery}&rdquo;
              </span>
            </span>
          ) : (
            <span>Mention someone</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-[10px] text-muted-foreground">
          {loading ? (
            <LoadingSpinner size="sm" className="size-3" aria-hidden />
          ) : (
            <>
              <kbd className="rounded border bg-muted px-1 py-px font-sans leading-none">
                ↑↓
              </kbd>
              <span className="inline-flex items-center gap-0.5">
                <CornerDownLeft className="size-2.5" aria-hidden />
                Enter
              </span>
            </>
          )}
        </div>
      </div>

      {loading && total === 0 && (
        <div className="space-y-1 px-2 py-2" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-2.5 rounded-md px-2 py-1.5">
              <div className="size-7 shrink-0 animate-pulse rounded-full bg-muted" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
                <div className="h-2.5 w-1/2 animate-pulse rounded bg-muted/70" />
              </div>
            </div>
          ))}
        </div>
      )}

      {total === 0 && !loading && (
        <div className="px-3 py-8 text-center">
          <p className="text-sm font-medium text-foreground">No matches</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {trimmedQuery
              ? `Nothing found for “${trimmedQuery}”`
              : "No people available to mention"}
          </p>
        </div>
      )}

      {groups.map((group) =>
        group.items.length === 0 ? null : (
          <div key={group.type} className="px-1 py-1.5">
            <div
              className={cn(
                "flex items-center gap-1.5 px-2 pb-1 pt-0.5 text-[11px] font-medium tracking-wide",
                group.type === "member"
                  ? "text-primary"
                  : "text-amber-700 dark:text-amber-500"
              )}
            >
              {group.type === "member" ? (
                <User className="size-3 opacity-80" aria-hidden />
              ) : (
                <Building2 className="size-3 opacity-80" aria-hidden />
              )}
              {group.heading}
              <span className="ml-auto tabular-nums text-[10px] font-normal text-muted-foreground">
                {group.items.length}
              </span>
            </div>
            {group.items.map((s) => {
              const active = s.id === activeId;
              return (
                <button
                  key={`${s.type}:${s.id}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-active={active}
                  onPointerDown={(e) => {
                    // Keep editor focus (TipTap) and beat Radix outside-dismiss.
                    e.preventDefault();
                    onSelect(s);
                  }}
                  onMouseEnter={() => onHover(s)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors",
                    active
                      ? "bg-accent text-accent-foreground"
                      : "bg-transparent hover:bg-muted/70"
                  )}
                >
                  <Avatar
                    className={cn(
                      "size-7 ring-1 ring-border/60",
                      group.type === "customer" && "rounded-md"
                    )}
                  >
                    {s.avatarUrl && <AvatarImage src={s.avatarUrl} alt="" />}
                    <AvatarFallback
                      className={cn(
                        "text-[10px] font-medium",
                        group.type === "customer" && "rounded-md"
                      )}
                    >
                      {initials(s.label)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium leading-tight">
                      {s.label}
                    </span>
                    {s.secondary && (
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {s.secondary}
                      </span>
                    )}
                  </span>
                  {group.type === "customer" && s.hasPortalAccess === false && (
                    <span className="shrink-0 rounded border border-border/80 px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground">
                      No portal
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
