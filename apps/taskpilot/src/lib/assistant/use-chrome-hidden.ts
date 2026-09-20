"use client";

import { useEffect, useState } from "react";

/**
 * Hide Ask TaskPilot chrome while a modal Dialog/Sheet is open, or while
 * board DnD is active. Does not hide during an active product tour.
 */
export function useAssistantChromeHidden(): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    function tourActive(): boolean {
      return !!(
        document.querySelector(".driver-active-element") ||
        document.querySelector("#driver-popover-content") ||
        document.body.classList.contains("driver-active")
      );
    }

    function modalOpen(): boolean {
      const dialog = document.querySelector(
        '[data-slot="dialog-overlay"][data-state="open"]'
      );
      const sheet = document.querySelector(
        '[data-slot="sheet-overlay"][data-state="open"]'
      );
      return !!(dialog || sheet);
    }

    function boardDragging(): boolean {
      return document.body.dataset.boardDragging === "1";
    }

    function refresh() {
      if (tourActive()) {
        setHidden(false);
        return;
      }
      setHidden(modalOpen() || boardDragging());
    }

    refresh();
    const obs = new MutationObserver(refresh);
    obs.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-board-dragging", "class"],
      childList: true,
      subtree: true,
    });

    return () => obs.disconnect();
  }, []);

  return hidden;
}

/** True while the org Messages hub dialog is mounted. */
export function useMessagesHubOpen(): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function refresh() {
      setOpen(!!document.querySelector('[data-chat-hub="open"]'));
    }
    refresh();
    const obs = new MutationObserver(refresh);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, []);

  return open;
}
