/** Selector for the TipTap mention suggestion popup (portaled to document.body). */
export const MENTION_POPUP_SELECTOR = "[data-mention-popup]";

/** True when a pointer/focus event targets the mention suggestion popup. */
export function isMentionPopupTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(MENTION_POPUP_SELECTOR));
}
