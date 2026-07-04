import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { setupUserProfile } from "@/lib/user-setup";
import { setWorkspaceCookie } from "@/lib/workspace-middleware";
import {
  buildResetPasswordPath,
  isPasswordResetPath,
  safeInternalPath,
} from "@/lib/auth/safe-redirect";

/**
 * Email confirmation callback handler for Supabase Auth.
 *
 * Handles the email verification link users receive after signup, and password
 * recovery links that use the token_hash delivery mode.
 *
 * Query params:
 * - token_hash: The verification token hash from Supabase
 * - type: "signup" | "recovery" | "email_change" | "magiclink"
 * - next: Optional safe internal path (recovery defaults to /reset-password)
 *
 * Supabase dashboard — Reset password email template (token-hash mode):
 *   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery
 *
 * Add `{APP_URL}/auth/confirm` to Auth redirect allow list.
 */
export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type") as
    | "signup"
    | "recovery"
    | "email_change"
    | "magiclink"
    | null;
  const nextParam = requestUrl.searchParams.get("next");
  const origin = requestUrl.origin;

  if (!tokenHash || !type) {
    console.error("Email confirmation: Missing token_hash or type");
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("Invalid verification link. Please try signing up again.")}`
    );
  }

  const supabase = await createSupabaseServer();

  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type,
  });

  if (error) {
    console.error("Email confirmation error:", error);
    const message =
      type === "recovery"
        ? "This password reset link is invalid or has expired. Please request a new one."
        : error.message;
    const dest =
      type === "recovery"
        ? `${origin}/forgot-password?error=${encodeURIComponent(message)}`
        : `${origin}/login?error=${encodeURIComponent(message)}`;
    return NextResponse.redirect(dest);
  }

  if (type === "signup" && data.user) {
    const user = data.user;
    const userEmail = user.email;

    if (userEmail && user.id) {
      try {
        const metadata = user.user_metadata || {};

        const displayName =
          metadata.display_name ||
          metadata.full_name ||
          metadata.name ||
          userEmail.split("@")[0];

        const result = await setupUserProfile({
          userId: user.id,
          email: userEmail,
          displayName,
          avatarUrl: metadata.avatar_url || null,
          phoneNumber: metadata.phone_number || null,
          pinCode: metadata.pin_code || null,
          city: metadata.city || null,
          state: metadata.state || null,
          country: metadata.country || null,
          signupSource: "direct",
        });

        if (result.workspace) {
          await setWorkspaceCookie(result.workspace.id);
        }

        return NextResponse.redirect(`${origin}/onboarding`);
      } catch (dbError) {
        console.error("Database error during email confirmation:", dbError);
        return NextResponse.redirect(`${origin}/onboarding`);
      }
    }
  }

  if (type === "recovery") {
    const next = safeInternalPath(nextParam, "");
    const resetPath =
      next && isPasswordResetPath(next)
        ? next
        : next
          ? buildResetPasswordPath(next)
          : buildResetPasswordPath(null);
    return NextResponse.redirect(`${origin}${resetPath}`);
  }

  if (type === "email_change") {
    return NextResponse.redirect(`${origin}/settings`);
  }

  return NextResponse.redirect(`${origin}/dashboard`);
}
