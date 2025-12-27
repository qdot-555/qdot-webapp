import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { setupUserProfile } from "@/lib/user-setup";
import { setWorkspaceCookie } from "@/lib/workspace-middleware";

/**
 * Email confirmation callback handler for Supabase Auth.
 *
 * This route handles the email verification link that users receive after signup.
 * It verifies the token, creates the user profile from stored metadata,
 * and redirects to onboarding.
 *
 * Query params:
 * - token_hash: The verification token hash from Supabase
 * - type: The type of verification (e.g., "signup", "recovery", "email_change")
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
  const origin = requestUrl.origin;

  // Handle missing parameters
  if (!tokenHash || !type) {
    console.error("Email confirmation: Missing token_hash or type");
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("Invalid verification link. Please try signing up again.")}`
    );
  }

  const supabase = await createSupabaseServer();

  // Verify the OTP token
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type,
  });

  if (error) {
    console.error("Email confirmation error:", error);
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(error.message)}`
    );
  }

  // For signup confirmations, create the user profile
  if (type === "signup" && data.user) {
    const user = data.user;
    const userEmail = user.email;

    if (userEmail && user.id) {
      try {
        // Extract profile data from user metadata (stored during signup)
        const metadata = user.user_metadata || {};

        const displayName =
          metadata.display_name ||
          metadata.full_name ||
          metadata.name ||
          userEmail.split("@")[0];

        // Create profile using the stored metadata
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

        // Set workspace cookie for the new user
        if (result.workspace) {
          await setWorkspaceCookie(result.workspace.id);
        }

        // Redirect to onboarding for new users
        return NextResponse.redirect(`${origin}/onboarding`);
      } catch (dbError) {
        console.error("Database error during email confirmation:", dbError);
        // Even if profile creation fails, user is authenticated
        // Redirect to onboarding which will handle incomplete profile
        return NextResponse.redirect(`${origin}/onboarding`);
      }
    }
  }

  // For other confirmation types (recovery, email_change), redirect to appropriate pages
  if (type === "recovery") {
    // Password recovery - redirect to reset password page
    return NextResponse.redirect(`${origin}/reset-password`);
  }

  if (type === "email_change") {
    // Email change - redirect to settings or dashboard
    return NextResponse.redirect(`${origin}/settings`);
  }

  // Default: redirect to dashboard
  return NextResponse.redirect(`${origin}/dashboard`);
}

