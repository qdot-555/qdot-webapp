/**
 * Feature flag for the rich text editor. Disable by setting
 * NEXT_PUBLIC_RICHTEXT_ENABLED="false" to fall back to the plain
 * mention-aware textarea. Defaults to enabled.
 */
export const RICHTEXT_ENABLED =
  process.env.NEXT_PUBLIC_RICHTEXT_ENABLED !== "false";

/** Max plain-text (visible) length, mirroring the previous textarea limits. */
export const RICHTEXT_MAX_PLAIN = {
  description: 4000,
  comment: 8000,
  conversation: 8000,
} as const;

/** Hard cap on raw HTML length to bound storage regardless of markup. */
export const RICHTEXT_MAX_HTML = 50000;
