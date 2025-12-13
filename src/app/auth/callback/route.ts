import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer } from "@/lib/supabase/server";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";

/**
 * OAuth callback handler for Supabase Auth.
 * 
 * This route handles the OAuth callback from providers like Google and Microsoft.
 * It exchanges the authorization code for a session and creates a profile if needed.
 * 
 * Query params:
 * - code: The authorization code from the OAuth provider
 * - next: The URL to redirect to after successful auth (default: /dashboard)
 */
export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const next = requestUrl.searchParams.get("next") ?? "/dashboard";
  const origin = requestUrl.origin;

  if (code) {
    const supabase = await createSupabaseServer();
    
    // Exchange the code for a session
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error("OAuth callback error:", error);
      // Redirect to login with error
      return NextResponse.redirect(
        `${origin}/login?error=${encodeURIComponent(error.message)}`
      );
    }

    if (data.user) {
      const userEmail = data.user.email;
      
      if (userEmail) {
        try {
          // Check if profile exists
          const existingProfile = await db
            .select({ email: profiles.email })
            .from(profiles)
            .where(eq(profiles.email, userEmail))
            .limit(1);

          if (existingProfile.length === 0) {
            // New user via OAuth - create profile with available info
            const userMetadata = data.user.user_metadata || {};
            const displayName = 
              userMetadata.full_name || 
              userMetadata.name || 
              userMetadata.preferred_username ||
              userEmail.split("@")[0];

            const now = new Date();
            await db.insert(profiles).values({
              email: userEmail,
              displayName: displayName,
              avatarUrl: userMetadata.avatar_url || userMetadata.picture || null,
              createdAt: now,
              updatedAt: now,
            });

            // New OAuth user should go to onboarding
            return NextResponse.redirect(`${origin}/onboarding`);
          }
          
          // Existing user - redirect to the intended destination
          return NextResponse.redirect(`${origin}${next}`);
        } catch (dbError) {
          console.error("Database error during OAuth callback:", dbError);
          // Even if profile creation fails, user is authenticated
          // Redirect to intended destination, onboarding will handle missing profile
          return NextResponse.redirect(`${origin}${next}`);
        }
      }
    }

    // User authenticated but no email - redirect to intended destination
    return NextResponse.redirect(`${origin}${next}`);
  }

  // No code provided - redirect to login
  return NextResponse.redirect(`${origin}/login`);
}

