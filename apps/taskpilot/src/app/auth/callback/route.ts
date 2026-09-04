import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { setupUserProfile } from "@/lib/user-setup";
import { setWorkspaceCookie } from "@/lib/workspace-middleware";
import {
  isPasswordResetPath,
  safeInternalPath,
} from "@/lib/auth/safe-redirect";
import { resolvePostAuthPath, sessionNeedsMfaChallenge } from "@/lib/auth/mfa";

/**
 * OAuth / PKCE callback handler for Supabase Auth.
 *
 * Password recovery emails redirect directly to /reset-password (client page)
 * so hash tokens are preserved. This route still handles:
 * - OAuth (Google, Microsoft)
 * - Legacy recovery links that include ?code= (PKCE) with next=/reset-password
 *
 * Query params:
 * - code: The authorization code from the provider / email link
 * - next: Safe internal path after auth (default: /dashboard)
 */
export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const next = safeInternalPath(
    requestUrl.searchParams.get("next"),
    "/dashboard"
  );
  const origin = requestUrl.origin;

  if (!code) {
    // No PKCE code. Recovery tokens in the URL hash never reach this server
    // route — if we redirect, the hash is lost. Ask for a fresh reset email.
    if (isPasswordResetPath(next)) {
      return NextResponse.redirect(
        `${origin}/forgot-password?error=${encodeURIComponent(
          "This reset link could not be opened. Please request a new password reset email and use the latest link."
        )}`
      );
    }
    return NextResponse.redirect(`${origin}/login`);
  }

  const supabase = await createSupabaseServer();

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    console.error("Auth callback error:", error);
    const dest = isPasswordResetPath(next)
      ? `${origin}/forgot-password?error=${encodeURIComponent(
          "This password reset link is invalid or has expired. Please request a new one."
        )}`
      : `${origin}/login?error=${encodeURIComponent(error.message)}`;
    return NextResponse.redirect(dest);
  }

  // Password recovery (PKCE): skip onboarding / dashboard branching.
  if (isPasswordResetPath(next)) {
    if (data.user?.email) {
      try {
        const existingProfile = await db
          .select({ activeWorkspaceId: profiles.activeWorkspaceId })
          .from(profiles)
          .where(eq(profiles.email, data.user.email))
          .limit(1);

        if (existingProfile[0]?.activeWorkspaceId) {
          await setWorkspaceCookie(existingProfile[0].activeWorkspaceId);
        }
      } catch (dbError) {
        console.error(
          "Database error during password recovery callback:",
          dbError
        );
      }
    }
    return NextResponse.redirect(`${origin}${next}`);
  }

  if (data.user) {
    const userId = data.user.id;
    const userEmail = data.user.email;

    if (userEmail && userId) {
      try {
        const existingProfile = await db
          .select({
            email: profiles.email,
            activeWorkspaceId: profiles.activeWorkspaceId,
          })
          .from(profiles)
          .where(eq(profiles.email, userEmail))
          .limit(1);

        if (existingProfile.length === 0) {
          const userMetadata = data.user.user_metadata || {};
          const displayName =
            userMetadata.full_name ||
            userMetadata.name ||
            userMetadata.preferred_username ||
            userEmail.split("@")[0];

          const result = await setupUserProfile({
            userId,
            email: userEmail,
            displayName,
            avatarUrl:
              userMetadata.avatar_url || userMetadata.picture || null,
            signupSource: "direct",
          });

          if (result.workspace) {
            await setWorkspaceCookie(result.workspace.id);
          }

          const needsMfa = await sessionNeedsMfaChallenge(supabase);
          const dest = resolvePostAuthPath({
            needsMfaChallenge: needsMfa,
            isPasswordRecovery: false,
            intendedPath: "/onboarding",
          });
          return NextResponse.redirect(`${origin}${dest}`);
        }

        if (existingProfile[0].activeWorkspaceId) {
          await setWorkspaceCookie(existingProfile[0].activeWorkspaceId);
        }

        const needsMfa = await sessionNeedsMfaChallenge(supabase);
        const dest = resolvePostAuthPath({
          needsMfaChallenge: needsMfa,
          isPasswordRecovery: false,
          intendedPath: next,
        });
        return NextResponse.redirect(`${origin}${dest}`);
      } catch (dbError) {
        console.error("Database error during OAuth callback:", dbError);
        const needsMfa = await sessionNeedsMfaChallenge(supabase);
        const dest = resolvePostAuthPath({
          needsMfaChallenge: needsMfa,
          isPasswordRecovery: false,
          intendedPath: next,
        });
        return NextResponse.redirect(`${origin}${dest}`);
      }
    }
  }

  const needsMfa = await sessionNeedsMfaChallenge(supabase);
  const dest = resolvePostAuthPath({
    needsMfaChallenge: needsMfa,
    isPasswordRecovery: false,
    intendedPath: next,
  });
  return NextResponse.redirect(`${origin}${dest}`);
}
