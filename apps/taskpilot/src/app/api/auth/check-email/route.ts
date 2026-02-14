import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";

const CheckEmailSchema = z.object({
  email: z.string().email("Valid email is required"),
});

/**
 * GET /api/auth/check-email?email=user@example.com
 * 
 * Checks if an email address is already registered.
 * Used for real-time duplicate detection during signup.
 * 
 * Query params:
 * - email: string - The email to check
 * 
 * Response:
 * - exists: boolean - Whether the email is already registered
 * - ok: boolean - Whether the request was successful
 */
export async function GET(req: NextRequest) {
  const searchParams = req.nextUrl.searchParams;
  const email = searchParams.get("email");

  if (!email) {
    return NextResponse.json(
      { ok: false, error: "Email parameter is required" },
      { status: 400 }
    );
  }

  const parse = CheckEmailSchema.safeParse({ email });
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Invalid email" },
      { status: 400 }
    );
  }

  const normalizedEmail = email.toLowerCase().trim();

  try {
    const existing = await db
      .select({ email: profiles.email })
      .from(profiles)
      .where(eq(profiles.email, normalizedEmail))
      .limit(1);

    return NextResponse.json({
      ok: true,
      exists: existing.length > 0,
    });
  } catch (error) {
    console.error("Error checking email availability:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to check email" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/auth/check-email
 * 
 * Alternative POST endpoint for checking email availability.
 * Useful when you want to include additional data in the request body.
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

  const parse = CheckEmailSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json(
      { ok: false, error: parse.error.issues[0]?.message || "Invalid email" },
      { status: 400 }
    );
  }

  const normalizedEmail = parse.data.email.toLowerCase().trim();

  try {
    const existing = await db
      .select({ email: profiles.email })
      .from(profiles)
      .where(eq(profiles.email, normalizedEmail))
      .limit(1);

    return NextResponse.json({
      ok: true,
      exists: existing.length > 0,
    });
  } catch (error) {
    console.error("Error checking email availability:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to check email" },
      { status: 500 }
    );
  }
}

