/**
 * Authentication provider feature flags.
 *
 * Centralizes the toggle that switches the app between the legacy Supabase
 * OTP/session flow and the MSG91 + custom session flow. Keeping this in one
 * place avoids leaking environment lookups across the codebase (DRY) and gives
 * us a single chokepoint for rollback during the migration.
 */

export type AuthProvider = "supabase" | "msg91_custom";

const MSG91_PROVIDER_VALUE = "msg91_custom";

function normalize(value: string | undefined | null): AuthProvider {
  return value?.toLowerCase() === MSG91_PROVIDER_VALUE
    ? "msg91_custom"
    : "supabase";
}

/**
 * Server-side resolution of the active auth provider.
 *
 * Reads the (server-only) `AUTH_PROVIDER` env var. Defaults to `supabase`
 * so existing deployments keep working until the flag is explicitly flipped.
 */
export function getAuthProvider(): AuthProvider {
  return normalize(process.env.AUTH_PROVIDER);
}

/** Convenience: returns `true` if the MSG91 flow is enabled on the server. */
export function isMsg91AuthEnabled(): boolean {
  return getAuthProvider() === "msg91_custom";
}

/**
 * Client-side resolution of the active auth provider.
 *
 * Uses a `NEXT_PUBLIC_` mirror so the browser bundle can know whether to
 * load the MSG91 widget. The two flags MUST be set together to avoid a
 * client/server mismatch.
 */
export function getAuthProviderClient(): AuthProvider {
  return normalize(process.env.NEXT_PUBLIC_AUTH_PROVIDER);
}

/** Convenience: returns `true` if the MSG91 flow is enabled in the browser. */
export function isMsg91AuthEnabledClient(): boolean {
  return getAuthProviderClient() === "msg91_custom";
}
