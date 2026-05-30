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
        popupEl.style.top = `${rect.bottom + window.scrollY + 4}px`;
        popupEl.style.left = `${rect.left + window.scrollX}px`;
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
          popupEl.style.position = "absolute";
          popupEl.style.zIndex = "60";
          popupEl.appendChild(component.element);
          document.body.appendChild(popupEl);
          reposition(props.clientRect?.());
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
