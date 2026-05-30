"use client";

import { useEffect, useRef } from "react";
import { Building2, Loader2, User } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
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

  return (
    <div
      ref={containerRef}
      className="max-h-72 w-72 overflow-y-auto overflow-x-hidden p-1"
      role="listbox"
      aria-label="Mention suggestions"
    >
      <div className="flex items-center justify-between px-2 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        <span>Tag a member or customer</span>
        {loading && <Loader2 className="size-3 animate-spin" aria-hidden />}
      </div>

      {total === 0 && !loading && (
        <div className="px-2 py-6 text-center text-sm text-muted-foreground">
          {query ? `No matches for "${query}"` : "No people to mention"}
        </div>
      )}

      {groups.map((group) =>
        group.items.length === 0 ? null : (
          <div key={group.type} className="py-1">
            <div
              className={cn(
                "flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide",
                group.type === "member"
                  ? "text-primary"
                  : "text-amber-600 dark:text-amber-500"
              )}
            >
              {group.type === "member" ? (
                <User className="size-3" aria-hidden />
              ) : (
                <Building2 className="size-3" aria-hidden />
              )}
              {group.heading}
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
                  onMouseDown={(e) => {
                    // Prevent the textarea from losing focus before select.
                    e.preventDefault();
                    onSelect(s);
                  }}
                  onMouseEnter={() => onHover(s)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-sm border-l-2 px-2 py-1.5 text-left text-sm",
                    group.type === "member"
                      ? "border-l-primary/70"
                      : "border-l-amber-500/70",
                    active ? "bg-accent text-accent-foreground" : "bg-transparent"
                  )}
                >
                  <Avatar className="size-6">
                    {s.avatarUrl && <AvatarImage src={s.avatarUrl} alt="" />}
                    <AvatarFallback className="text-[10px]">
                      {initials(s.label)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.label}</span>
                    {s.secondary && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {s.secondary}
                      </span>
                    )}
                  </span>
                  {group.type === "customer" && s.hasPortalAccess === false && (
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      no portal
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
