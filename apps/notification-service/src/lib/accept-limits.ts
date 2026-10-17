/** Max serialized size for per-intent `meta` (DoS / storage guard). */
export const META_MAX_JSON_LENGTH = 4096;
/** Max intents accepted in one request. */
export const NOTIFY_BATCH_MAX = 100;

export function isMetaWithinLimit(
  meta: Record<string, unknown> | null | undefined
): boolean {
  if (meta == null) return true;
  try {
    return JSON.stringify(meta).length <= META_MAX_JSON_LENGTH;
  } catch {
    return false;
  }
}
