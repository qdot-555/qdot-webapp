import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findProfileByPhone } from "@/lib/auth/profile-lookup";

const LookupSchema = z.object({
  phoneNumber: z.string().min(1, "Phone number is required"),
});

/**
 * POST /api/auth/lookup-email
 *
 * Looks up a user's email address by their phone number.
 * Used for the phone number + password login flow.
 *
 * Request body:
 *   - phoneNumber: string - The phone number to look up
 *
 * Response:
 *   - 200 { ok: true,  email }            - found
 *   - 400 { ok: false, error }            - bad input
 *   - 404 { ok: false, error }            - phone not registered
 *   - 500 { ok: false, error }            - lookup failure
 */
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

  const parse = LookupSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  try {
    const profile = await findProfileByPhone(parse.data.phoneNumber);
    if (profile) {
      return NextResponse.json({ ok: true, email: profile.email });
    }
    return NextResponse.json(
      { ok: false, error: "Phone number not registered" },
      { status: 404 }
    );
  } catch (error) {
    console.error("Error looking up email by phone:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to lookup email" },
      { status: 500 }
    );
  }
}
