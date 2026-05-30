import { useMemo } from "react";

export type MentionTrigger = {
  /** Index of the "@" character in the value. */
  atIndex: number;
  /** Query text typed after "@" up to the caret. */
  query: string;
  /** Caret position (selectionStart) the query ends at. */
  caret: number;
};

/**
 * Detect an active "@mention" trigger given the textarea value and caret.
 *
 * A trigger is active when the caret sits within a run of non-whitespace
 * characters that begins with "@", and that "@" is at the start of the text
 * or preceded by whitespace (so emails like a@b are NOT treated as mentions).
 */
export function detectMentionTrigger(
  value: string,
  caret: number,
  maxQueryLength = 50
): MentionTrigger | null {
  if (caret <= 0 || caret > value.length) return null;

  // Walk back from the caret to find the nearest "@" with no whitespace between.
  let i = caret - 1;
  while (i >= 0) {
    const ch = value[i];
    if (ch === "@") break;
    if (ch === " " || ch === "\n" || ch === "\t" || ch === "\r") return null;
    i--;
  }
  if (i < 0 || value[i] !== "@") return null;

  const prev = i > 0 ? value[i - 1] : "";
  const atStart = i === 0;
  const precededByBoundary = atStart || /\s/.test(prev);
  if (!precededByBoundary) return null;

  const query = value.slice(i + 1, caret);
  if (query.length > maxQueryLength) return null;
  // Disallow a second "@" inside the query.
  if (query.includes("@")) return null;

  return { atIndex: i, query, caret };
}

export function useMentionTrigger(
  value: string,
  caret: number | null,
  enabled: boolean
): MentionTrigger | null {
  return useMemo(() => {
    if (!enabled || caret == null) return null;
    return detectMentionTrigger(value, caret);
  }, [value, caret, enabled]);
}
