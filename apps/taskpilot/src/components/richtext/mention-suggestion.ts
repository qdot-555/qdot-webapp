import { ReactRenderer } from "@tiptap/react";
import type { SuggestionOptions, SuggestionProps } from "@tiptap/suggestion";
import { MentionPopup, type MentionPopupHandle } from "@/components/richtext/MentionPopup";
import type { MentionSearchFn } from "@/components/mentions/search";
import type { MentionSuggestion } from "@/components/mentions/types";

const DEBOUNCE_MS = 200;

type MentionCommandItem = {
  id: string;
  type: MentionSuggestion["type"];
  label: string;
};

/**
 * Builds the TipTap mention `suggestion` config. Suggestions are fetched via the
 * provided search strategy (task-backed or local) and rendered with our
 * categorized Member/Customer popup, positioned at the caret via TipTap's
 * managed `mount` (Floating UI + outside-click dismiss that ignores the popup).
 */
export function createMentionSuggestion(
  search: MentionSearchFn
): Omit<SuggestionOptions<MentionSuggestion, MentionCommandItem>, "editor"> {
  return {
    char: "@",
    debounce: DEBOUNCE_MS,
    // Keep the popup open while typing; TipTap dismisses only outside editor+popup.
    dismissOnOutsideClick: true,
    floatingUi: { strategy: "fixed" },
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
      let unmount: (() => void) | null = null;

      const buildProps = (props: SuggestionProps<MentionSuggestion, MentionCommandItem>) => ({
        items: props.items,
        loading: props.loading ?? false,
        query: props.query,
        command: (item: MentionSuggestion) =>
          props.command({ id: item.id, type: item.type, label: item.label }),
      });

      return {
        onStart: (props) => {
          component = new ReactRenderer(MentionPopup, {
            props: buildProps(props),
            editor: props.editor,
          });

          const el = component.element as HTMLElement;
          el.dataset.mentionPopup = "";
          el.style.zIndex = "70";
          // Radix Sheet/Dialog sets pointer-events:none on body while modal.
          el.style.pointerEvents = "auto";

          // TipTap mounts into the container, positions with Floating UI, and
          // wires dismissOnOutsideClick so clicks inside the popup are kept.
          unmount = props.mount(el);
        },
        onUpdate: (props) => {
          component?.updateProps(buildProps(props));
        },
        onKeyDown: (props) => {
          if (props.event.key === "Escape") return false;
          return component?.ref?.onKeyDown(props.event) ?? false;
        },
        onExit: () => {
          unmount?.();
          unmount = null;
          component?.destroy();
          component = null;
        },
      };
    },
  };
}
