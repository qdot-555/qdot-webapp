/**
 * Feature flag for the in-app File Explorer.
 * Enable by setting FILE_EXPLORER_ENABLED="true" (or NEXT_PUBLIC_FILE_EXPLORER_ENABLED="true" for client).
 * Defaults to false until index backfill completes for rollout orgs.
 */

export const FILE_EXPLORER_ENABLED =
  process.env.FILE_EXPLORER_ENABLED === "true" ||
  process.env.NEXT_PUBLIC_FILE_EXPLORER_ENABLED === "true";

/** Client-safe mirror (bundled via NEXT_PUBLIC_*). */
export const FILE_EXPLORER_ENABLED_PUBLIC =
  process.env.NEXT_PUBLIC_FILE_EXPLORER_ENABLED === "true";
