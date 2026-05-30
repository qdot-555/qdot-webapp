/**
 * Feature flag for the @mention feature. Disable by setting
 * NEXT_PUBLIC_MENTIONS_ENABLED="false" (e.g. for a staged rollout).
 * Defaults to enabled.
 */
export const MENTIONS_ENABLED =
  process.env.NEXT_PUBLIC_MENTIONS_ENABLED !== "false";
