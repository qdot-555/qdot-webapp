import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findProfilesByPhone } from "@/lib/auth/profile-lookup";
import { createSupabaseServer } from "@/lib/supabase/server";
import { setWorkspaceCookie } from "@/lib/workspace-middleware";

/**
 * POST /api/auth/otp/complete
 *
 * Called after the client has verified the OTP and established a Supabase
 * session. Confirms the session user matches the registered profile for the
 * phone number and sets the workspace cookie.
 *
 * Request body: { phone: string }
 */

const CompleteSchema = z.object({
  phone: z.string().min(1, "Phone number is required"),
});

export async function POST(req: NextRequest) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON" },
      { status: 400 }
    );
  }

  const parsed = CompleteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid input",
      },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.id) {
    return NextResponse.json(
      { ok: false, error: "Not authenticated" },
      { status: 401 }
    );
  }

  const phone = parsed.data.phone.trim();
  const matchingProfiles = await findProfilesByPhone(phone);

  if (matchingProfiles.length === 0) {
    await supabase.auth.signOut();
    return NextResponse.json(
      {
        ok: false,
        code: "not_registered",
        error: "This phone number is not registered.",
      },
      { status: 404 }
    );
  }

  if (matchingProfiles.length > 1) {
    await supabase.auth.signOut();
    return NextResponse.json(
      {
        ok: false,
        code: "duplicate_phone",
        error:
          "This phone number is linked to multiple accounts. Please contact support.",
      },
      { status: 409 }
    );
  }

  const profile = matchingProfiles[0];
  if (!profile.userId || profile.userId !== user.id) {
    console.warn(
      "[api/auth/otp/complete] session user does not match profile:",
      { sessionUserId: user.id, profileUserId: profile.userId }
    );
    await supabase.auth.signOut();
    return NextResponse.json(
      {
        ok: false,
        error: "Phone login could not be verified for this account.",
      },
      { status: 403 }
    );
  }

  if (profile.activeWorkspaceId) {
    await setWorkspaceCookie(profile.activeWorkspaceId);
  }

  return NextResponse.json({
    ok: true,
    user: {
      id: profile.userId,
      email: profile.email,
      displayName: profile.displayName,
      phoneNumber: profile.phoneNumber,
    },
    activeWorkspaceId: profile.activeWorkspaceId,
  });
}
