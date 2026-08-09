/**
 * Feature flag for Bring Your Own Storage (Google Drive Phase 1).
 * Disable by setting NEXT_PUBLIC_BYO_STORAGE_ENABLED="false".
 * Defaults to enabled so local/dev can exercise the settings UI;
 * production can gate via env + org allowlist.
 */
export const BYO_STORAGE_ENABLED =
  process.env.NEXT_PUBLIC_BYO_STORAGE_ENABLED !== "false";

/**
 * Optional comma-separated org IDs allowed to use BYO storage during pilot.
 * Empty / unset = all orgs (when feature flag is on).
 */
export function isByoStorageAllowedForOrg(orgId: string | null | undefined): boolean {
  if (!BYO_STORAGE_ENABLED) return false;
  if (!orgId) return false;
  const raw = process.env.BYO_STORAGE_ORG_ALLOWLIST?.trim();
  if (!raw) return true;
  const allowed = new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
  return allowed.has(orgId);
}
