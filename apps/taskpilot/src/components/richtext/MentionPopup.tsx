"use client";

import { forwardRef, useImperativeHandle, useMemo, useState } from "react";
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

    const activeId = items[activeIndex]?.id ?? null;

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
          const item = items[activeIndex];
          if (item) {
            command(item);
            return true;
          }
        }
        return false;
      },
    }));

    return (
      <div className="rounded-md border bg-popover text-popover-foreground shadow-md">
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
