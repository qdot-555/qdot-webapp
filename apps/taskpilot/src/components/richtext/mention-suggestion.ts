import { ReactRenderer } from "@tiptap/react";
import type { SuggestionOptions } from "@tiptap/suggestion";
import { MentionPopup, type MentionPopupHandle } from "@/components/richtext/MentionPopup";
import type { MentionSearchFn } from "@/components/mentions/search";
import type { MentionSuggestion } from "@/components/mentions/types";

/**
 * Builds the TipTap mention `suggestion` config. Suggestions are fetched via the
 * provided search strategy (task-backed or local) and rendered with our
 * categorized Member/Customer popup, positioned at the caret.
 */
export function createMentionSuggestion(
  search: MentionSearchFn
): Omit<SuggestionOptions, "editor"> {
  return {
    char: "@",
    items: async ({ query }) => {
      try {
        const { members, customers } = await search(query);
        return [...members, ...customers];
      } catch {
        return [];
      }
    },
    render: () => {
      let component: ReactRenderer<MentionPopupHandle> | null = null;
      let popupEl: HTMLDivElement | null = null;

      const reposition = (rect: DOMRect | null | undefined) => {
        if (!popupEl || !rect) return;
        const gap = 6;
        const pad = 8;
        const height = popupEl.offsetHeight || 288;
        const width = popupEl.offsetWidth || 320;
        const spaceBelow = window.innerHeight - rect.bottom;
        const placeAbove = spaceBelow < height + gap && rect.top > spaceBelow;
        let top = placeAbove ? rect.top - height - gap : rect.bottom + gap;
        let left = rect.left;
        top = Math.max(pad, Math.min(top, window.innerHeight - height - pad));
        left = Math.max(pad, Math.min(left, window.innerWidth - width - pad));
        popupEl.style.top = `${top}px`;
        popupEl.style.left = `${left}px`;
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const buildProps = (props: any) => ({
        items: props.items as MentionSuggestion[],
        loading: false,
        query: props.query as string,
        command: (item: MentionSuggestion) =>
          props.command({ id: item.id, type: item.type, label: item.label }),
      });

      return {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onStart: (props: any) => {
          component = new ReactRenderer(MentionPopup, {
            props: buildProps(props),
            editor: props.editor,
          });
          popupEl = document.createElement("div");
          popupEl.style.position = "fixed";
          popupEl.style.zIndex = "70";
          // Radix Sheet/Dialog sets pointer-events:none on body while modal.
          // Portaled popups inherit that, so clicks/hover die while keyboard still works.
          popupEl.style.pointerEvents = "auto";
          popupEl.appendChild(component.element);
          document.body.appendChild(popupEl);
          reposition(props.clientRect?.());
          // Re-measure after mount so flip/clamp uses real popup size.
          requestAnimationFrame(() => reposition(props.clientRect?.()));
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onUpdate: (props: any) => {
          component?.updateProps(buildProps(props));
          reposition(props.clientRect?.());
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onKeyDown: (props: any) => {
          if (props.event.key === "Escape") return false;
          return component?.ref?.onKeyDown(props.event) ?? false;
        },
        onExit: () => {
          popupEl?.remove();
          popupEl = null;
          component?.destroy();
          component = null;
        },
      };
    },
  };
}
