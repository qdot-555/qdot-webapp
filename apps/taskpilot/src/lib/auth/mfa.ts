import { safeInternalPath } from "@/lib/auth/safe-redirect";

export const MFA_CHALLENGE_PATH = "/login/mfa";
export const MFA_ENROLL_SKIP_STORAGE_KEY = "taskpilot.mfa.enroll-skipped";

/**
 * True when the session completed a first factor but a verified second factor
 * is still required (optional MFA opted-in).
 */
export function sessionNeedsMfaChallengeFromLevels(
  currentLevel: string | null | undefined,
  nextLevel: string | null | undefined
): boolean {
  return currentLevel === "aal1" && nextLevel === "aal2";
}

export function mfaChallengePath(redirect?: string | null): string {
  const next = safeInternalPath(redirect, "/dashboard");
  const nextPath = next.split("?")[0]?.split("#")[0] ?? "";
  if (nextPath === MFA_CHALLENGE_PATH) {
    return MFA_CHALLENGE_PATH;
  }
  const params = new URLSearchParams();
  params.set("redirect", next);
  return `${MFA_CHALLENGE_PATH}?${params.toString()}`;
}

/**
 * Pages and first-factor auth APIs that must work at aal1 while MFA is pending.
 */
export function isMfaChallengeExemptPath(pathname: string): boolean {
  if (pathname === "/login" || pathname.startsWith("/login/")) return true;
  if (pathname === "/signup" || pathname.startsWith("/signup/")) return true;
  if (pathname === "/forgot-password" || pathname.startsWith("/forgot-password/")) {
    return true;
  }
  if (pathname === "/reset-password" || pathname.startsWith("/reset-password/")) {
    return true;
  }
  if (pathname.startsWith("/auth/")) return true;
  if (pathname.startsWith("/api/auth/")) return true;
  if (pathname === "/api/signup" || pathname.startsWith("/api/signup/")) return true;
  return false;
}

export function resolvePostAuthPath(options: {
  needsMfaChallenge: boolean;
  isPasswordRecovery: boolean;
  intendedPath: string;
}): string {
  if (options.isPasswordRecovery) return options.intendedPath;
  if (options.needsMfaChallenge) return mfaChallengePath(options.intendedPath);
  return options.intendedPath;
}

export async function sessionNeedsMfaChallenge(supabase: {
  auth: {
    mfa: {
      getAuthenticatorAssuranceLevel: () => Promise<{
        data: {
          currentLevel?: string | null;
          nextLevel?: string | null;
        } | null;
        error: unknown;
      }>;
    };
  };
}): Promise<boolean> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data) return false;
  return sessionNeedsMfaChallengeFromLevels(data.currentLevel, data.nextLevel);
}

type ListedMfaFactor = {
  id: string;
  factor_type?: string;
  status?: string;
};

export type MfaFactorList = {
  all?: ListedMfaFactor[];
  totp?: ListedMfaFactor[];
};

/**
 * Unverified TOTP rows left after a cancelled or interrupted enroll.
 * `listFactors().totp` is often verified-only; unfinished factors live in `all`.
 */
export function unverifiedTotpFactorIds(
  factors: MfaFactorList | null | undefined
): string[] {
  const fromAll = (factors?.all ?? [])
    .filter((factor) => factor.factor_type === "totp" && factor.status === "unverified")
    .map((factor) => factor.id);
  if (fromAll.length > 0) {
    return [...new Set(fromAll)];
  }
  return (factors?.totp ?? [])
    .filter((factor) => factor.status === "unverified")
    .map((factor) => factor.id);
}

type MfaFactorAdminClient = {
  auth: {
    mfa: {
      listFactors: () => Promise<{
        data: MfaFactorList | null;
        error: unknown;
      }>;
      unenroll: (args: { factorId: string }) => Promise<unknown>;
    };
  };
};

/** Drop unfinished TOTP enrolls so the user can start setup again. */
export async function purgeUnverifiedTotpFactors(
  supabase: MfaFactorAdminClient
): Promise<string[]> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) return [];
  const ids = unverifiedTotpFactorIds(data);
  for (const factorId of ids) {
    await supabase.auth.mfa.unenroll({ factorId });
  }
  return ids;
}
