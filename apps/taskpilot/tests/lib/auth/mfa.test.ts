import { describe, expect, it, vi } from "vitest";
import {
  isMfaChallengeExemptPath,
  mfaChallengePath,
  purgeUnverifiedTotpFactors,
  resolvePostAuthPath,
  sessionNeedsMfaChallenge,
  sessionNeedsMfaChallengeFromLevels,
  unverifiedTotpFactorIds,
} from "@/lib/auth/mfa";

describe("sessionNeedsMfaChallengeFromLevels", () => {
  it("requires a challenge only when aal1 can step up to aal2", () => {
    expect(sessionNeedsMfaChallengeFromLevels("aal1", "aal2")).toBe(true);
  });

  it("does not challenge users with no enrolled factor", () => {
    expect(sessionNeedsMfaChallengeFromLevels("aal1", "aal1")).toBe(false);
  });

  it("does not challenge a completed MFA session", () => {
    expect(sessionNeedsMfaChallengeFromLevels("aal2", "aal2")).toBe(false);
  });

  it("treats missing levels as no challenge", () => {
    expect(sessionNeedsMfaChallengeFromLevels(null, null)).toBe(false);
    expect(sessionNeedsMfaChallengeFromLevels(undefined, "aal2")).toBe(false);
  });
});

describe("mfaChallengePath", () => {
  it("defaults to dashboard", () => {
    expect(mfaChallengePath(null)).toBe("/login/mfa?redirect=%2Fdashboard");
  });

  it("preserves invitation redirect query params", () => {
    expect(mfaChallengePath("/invite/abc?x=1")).toBe(
      "/login/mfa?redirect=%2Finvite%2Fabc%3Fx%3D1"
    );
  });

  it("rejects open redirects", () => {
    expect(mfaChallengePath("https://evil.com")).toBe(
      "/login/mfa?redirect=%2Fdashboard"
    );
  });

  it("does not nest the challenge path as redirect", () => {
    expect(mfaChallengePath("/login/mfa")).toBe("/login/mfa");
    expect(mfaChallengePath("/login/mfa?redirect=%2Fdashboard")).toBe(
      "/login/mfa"
    );
  });
});

describe("isMfaChallengeExemptPath", () => {
  it("allows auth pages and first-factor APIs", () => {
    expect(isMfaChallengeExemptPath("/login")).toBe(true);
    expect(isMfaChallengeExemptPath("/login/mfa")).toBe(true);
    expect(isMfaChallengeExemptPath("/signup")).toBe(true);
    expect(isMfaChallengeExemptPath("/forgot-password")).toBe(true);
    expect(isMfaChallengeExemptPath("/reset-password")).toBe(true);
    expect(isMfaChallengeExemptPath("/auth/callback")).toBe(true);
    expect(isMfaChallengeExemptPath("/api/auth/otp/complete")).toBe(true);
    expect(isMfaChallengeExemptPath("/api/signup")).toBe(true);
  });

  it("does not exempt the app", () => {
    expect(isMfaChallengeExemptPath("/dashboard")).toBe(false);
    expect(isMfaChallengeExemptPath("/api/boards")).toBe(false);
    expect(isMfaChallengeExemptPath("/settings/profile")).toBe(false);
  });
});

describe("resolvePostAuthPath", () => {
  it("sends MFA users to the challenge with the intended next path", () => {
    expect(
      resolvePostAuthPath({
        needsMfaChallenge: true,
        isPasswordRecovery: false,
        intendedPath: "/onboarding",
      })
    ).toBe("/login/mfa?redirect=%2Fonboarding");
  });

  it("skips MFA for password recovery", () => {
    expect(
      resolvePostAuthPath({
        needsMfaChallenge: true,
        isPasswordRecovery: true,
        intendedPath: "/reset-password?recovery=1",
      })
    ).toBe("/reset-password?recovery=1");
  });

  it("uses the intended path when MFA is not required", () => {
    expect(
      resolvePostAuthPath({
        needsMfaChallenge: false,
        isPasswordRecovery: false,
        intendedPath: "/dashboard",
      })
    ).toBe("/dashboard");
  });
});

describe("sessionNeedsMfaChallenge", () => {
  function mockClient(
    currentLevel: string | null,
    nextLevel: string | null,
    error: { message: string } | null = null
  ): {
    auth: {
      mfa: {
        getAuthenticatorAssuranceLevel: () => Promise<{
          data: { currentLevel: string | null; nextLevel: string | null } | null;
          error: { message: string } | null;
        }>;
      };
    };
  } {
    return {
      auth: {
        mfa: {
          getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({
            data: error ? null : { currentLevel, nextLevel },
            error,
          }),
        },
      },
    };
  }

  it("reads AAL from the Auth MFA API", async () => {
    expect(await sessionNeedsMfaChallenge(mockClient("aal1", "aal2"))).toBe(
      true
    );
    expect(await sessionNeedsMfaChallenge(mockClient("aal1", "aal1"))).toBe(
      false
    );
  });

  it("does not challenge when the AAL call fails", async () => {
    expect(
      await sessionNeedsMfaChallenge(
        mockClient(null, null, { message: "unavailable" })
      )
    ).toBe(false);
  });
});

describe("unverifiedTotpFactorIds", () => {
  it("reads unfinished TOTP factors from all, not only verified totp", () => {
    expect(
      unverifiedTotpFactorIds({
        totp: [{ id: "verified-1", status: "verified", factor_type: "totp" }],
        all: [
          { id: "verified-1", status: "verified", factor_type: "totp" },
          { id: "pending-1", status: "unverified", factor_type: "totp" },
        ],
      })
    ).toEqual(["pending-1"]);
  });

  it("falls back to totp when all is empty", () => {
    expect(
      unverifiedTotpFactorIds({
        totp: [{ id: "pending-2", status: "unverified", factor_type: "totp" }],
        all: [],
      })
    ).toEqual(["pending-2"]);
  });
});

describe("purgeUnverifiedTotpFactors", () => {
  it("unenrolls only unverified TOTP factors", async () => {
    const unenroll = vi.fn().mockResolvedValue({ error: null });
    const supabase = {
      auth: {
        mfa: {
          listFactors: vi.fn().mockResolvedValue({
            data: {
              totp: [{ id: "v1", status: "verified", factor_type: "totp" }],
              all: [
                { id: "v1", status: "verified", factor_type: "totp" },
                { id: "u1", status: "unverified", factor_type: "totp" },
              ],
            },
            error: null,
          }),
          unenroll,
        },
      },
    };

    await expect(purgeUnverifiedTotpFactors(supabase)).resolves.toEqual(["u1"]);
    expect(unenroll).toHaveBeenCalledWith({ factorId: "u1" });
    expect(unenroll).toHaveBeenCalledTimes(1);
  });

  it("does nothing when listFactors fails", async () => {
    const unenroll = vi.fn();
    const supabase = {
      auth: {
        mfa: {
          listFactors: vi.fn().mockResolvedValue({
            data: null,
            error: { message: "network" },
          }),
          unenroll,
        },
      },
    };

    await expect(purgeUnverifiedTotpFactors(supabase)).resolves.toEqual([]);
    expect(unenroll).not.toHaveBeenCalled();
  });
});
