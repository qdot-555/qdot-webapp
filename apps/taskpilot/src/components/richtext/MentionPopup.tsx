"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from "react";
import { MentionSuggestList } from "@/components/mentions/MentionSuggestList";
import type { MentionSuggestion } from "@/components/mentions/types";

export type MentionPopupHandle = {
  onKeyDown: (event: KeyboardEvent) => boolean;
};

export type MentionPopupProps = {
  items: MentionSuggestion[];
  loading: boolean;
  query: string;
  command: (item: MentionSuggestion) => void;
};

/**
 * Suggestion popup for the TipTap mention extension. Reuses the categorized
 * Member/Customer list and exposes imperative keyboard handling so the editor's
 * keymap can drive navigation/selection.
 */
export const MentionPopup = forwardRef<MentionPopupHandle, MentionPopupProps>(
  function MentionPopup({ items, loading, query, command }, ref) {
    const [activeIndex, setActiveIndex] = useState(0);

    const { members, customers } = useMemo(() => {
      const m = items.filter((i) => i.type === "member");
      const c = items.filter((i) => i.type === "customer");
      return { members: m, customers: c };
    }, [items]);

    useEffect(() => {
      setActiveIndex(0);
    }, [items]);

    const safeIndex = items.length === 0 ? 0 : Math.min(activeIndex, items.length - 1);
    const activeId = items[safeIndex]?.id ?? null;

    useImperativeHandle(ref, () => ({
      onKeyDown: (event: KeyboardEvent) => {
        if (items.length === 0) return false;
        if (event.key === "ArrowDown") {
          setActiveIndex((i) => (i + 1) % items.length);
          return true;
        }
        if (event.key === "ArrowUp") {
          setActiveIndex((i) => (i - 1 + items.length) % items.length);
          return true;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          const item = items[safeIndex];
          if (item) {
            command(item);
            return true;
          }
        }
        return false;
      },
    }));

    return (
      <div className="pointer-events-auto overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg ring-1 ring-black/5 animate-in fade-in-0 zoom-in-95 duration-150">
        <MentionSuggestList
          members={members}
          customers={customers}
          activeId={activeId}
          loading={loading}
          query={query}
          onSelect={(s) => command(s)}
          onHover={(s) => setActiveIndex(items.findIndex((i) => i.id === s.id))}
        />
      </div>
    );
  }
);
