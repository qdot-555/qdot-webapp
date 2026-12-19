import type { PointerEvent } from "react";

/**
 * Moves a `.spotlight` card's glow to wherever the pointer is over it, through
 * the --mx and --my variables its ::before reads.
 */
export function trackSpotlight(event: PointerEvent<HTMLElement>) {
  const el = event.currentTarget;
  const box = el.getBoundingClientRect();
  el.style.setProperty("--mx", `${event.clientX - box.left}px`);
  el.style.setProperty("--my", `${event.clientY - box.top}px`);
}

/** Colours for a row of cards, so neighbours are told apart at a glance. */
export const CARD_TONES = [
  { tone: "#3b82f6", tile: "bg-blue-500/12 text-blue-600 dark:text-blue-400" },
  { tone: "#10b981", tile: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400" },
  { tone: "#f59e0b", tile: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  { tone: "#ec4899", tile: "bg-pink-500/12 text-pink-600 dark:text-pink-400" },
  { tone: "#8b5cf6", tile: "bg-violet-500/12 text-violet-600 dark:text-violet-400" },
  { tone: "#06b6d4", tile: "bg-cyan-500/12 text-cyan-600 dark:text-cyan-400" },
] as const;
