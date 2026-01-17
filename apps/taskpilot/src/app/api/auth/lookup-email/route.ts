import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";

const LookupSchema = z.object({
  phoneNumber: z.string().min(1, "Phone number is required"),
});

/**
 * POST /api/auth/lookup-email
 * 
 * Looks up a user's email address by their phone number.
 * Used for phone number + password login flow.
 * 
 * Request body:
 * - phoneNumber: string - The phone number to look up
 * 
 * Response:
 * - email: string - The associated email address (if found)
 * - error: string - Error message (if not found or error)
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

  const { phoneNumber } = parse.data;

  // Normalize phone number - remove spaces, dashes, parentheses
  const normalizedPhone = phoneNumber.replace(/[\s\-\(\)]/g, "");

  try {
    // Try to find the profile by phone number
    // We'll try multiple formats: exact match, with/without leading +, etc.
    const profiles_result = await db
      .select({ email: profiles.email, phoneNumber: profiles.phoneNumber })
      .from(profiles)
      .where(eq(profiles.phoneNumber, phoneNumber))
      .limit(1);

    if (profiles_result.length > 0) {
      return NextResponse.json({
        ok: true,
        email: profiles_result[0].email,
      });
    }

    // Try normalized version
    const profiles_normalized = await db
      .select({ email: profiles.email, phoneNumber: profiles.phoneNumber })
      .from(profiles)
      .where(eq(profiles.phoneNumber, normalizedPhone))
      .limit(1);

    if (profiles_normalized.length > 0) {
      return NextResponse.json({
        ok: true,
        email: profiles_normalized[0].email,
      });
    }

    // Try with + prefix if not present
    if (!normalizedPhone.startsWith("+")) {
      const withPlus = "+" + normalizedPhone;
      const profiles_with_plus = await db
        .select({ email: profiles.email })
        .from(profiles)
        .where(eq(profiles.phoneNumber, withPlus))
        .limit(1);

      if (profiles_with_plus.length > 0) {
        return NextResponse.json({
          ok: true,
          email: profiles_with_plus[0].email,
        });
      }
    }

    // Try without + prefix if present
    if (normalizedPhone.startsWith("+")) {
      const withoutPlus = normalizedPhone.slice(1);
      const profiles_without_plus = await db
        .select({ email: profiles.email })
        .from(profiles)
        .where(eq(profiles.phoneNumber, withoutPlus))
        .limit(1);

      if (profiles_without_plus.length > 0) {
        return NextResponse.json({
          ok: true,
          email: profiles_without_plus[0].email,
        });
      }
    }

    // Phone number not found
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

