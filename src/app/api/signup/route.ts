import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import { setupUserProfile } from "@/lib/user-setup";

const SignupSchema = z.object({
  email: z.string().email("Valid email is required"),
  displayName: z.string().min(1, "Name is required").max(100),
  phoneNumber: z.string().min(1, "Phone number is required").max(20),
  pinCode: z.string().min(1, "Pin code is required").max(20),
  city: z.string().max(100).optional().nullable(),
  state: z.string().max(100).optional().nullable(),
  country: z.string().max(100).optional().nullable(),
});

/**
 * POST /api/signup
 * Create or update user profile during signup.
 * Automatically creates a personal workspace for new users.
 */
export async function POST(req: NextRequest) {
  // Get authenticated user from Supabase
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized. Please sign in first." }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = SignupSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const { email, displayName, phoneNumber, pinCode, city, state, country } = parse.data;

  // Verify email matches authenticated user
  const normalizedEmail = email.toLowerCase().trim();
  if (normalizedEmail !== user.email.toLowerCase().trim()) {
    return NextResponse.json(
      { ok: false, error: "Email must match your authenticated account" },
      { status: 400 }
    );
  }

  try {
    // Setup user profile and personal workspace
    const result = await setupUserProfile({
      userId: user.id,
      email: normalizedEmail,
      displayName,
      phoneNumber,
      pinCode,
      city,
      state,
      country,
      signupSource: "direct",
    });

    return NextResponse.json({
      ok: true,
      profile: result.profile,
      workspace: result.workspace,
      isNewUser: result.isNewUser,
    }, { status: result.isNewUser ? 201 : 200 });
  } catch (e) {
    console.error("Signup profile creation error:", e);
    return NextResponse.json({ ok: false, error: "Failed to create profile" }, { status: 500 });
  }
}

