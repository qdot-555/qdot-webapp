import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";

const SignupSchema = z.object({
  email: z.string().email("Valid email is required"),
  displayName: z.string().min(1, "Name is required").max(100),
  phoneNumber: z.string().min(1, "Phone number is required").max(20),
  pinCode: z.string().min(1, "Pin code is required").max(20),
  city: z.string().max(100).optional().nullable(),
  state: z.string().max(100).optional().nullable(),
  country: z.string().max(100).optional().nullable(),
});

export async function POST(req: NextRequest) {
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

  const { displayName, phoneNumber, pinCode, city, state, country } = parse.data;
  // Normalize email to lowercase for consistent lookups
  const email = parse.data.email.toLowerCase().trim();

  try {
    // Check if profile already exists
    const existing = (
      await db
        .select({ email: profiles.email })
        .from(profiles)
        .where(eq(profiles.email, email))
        .limit(1)
    )[0];

    const now = new Date();

    if (existing) {
      // Update existing profile
      const updated = await db
        .update(profiles)
        .set({
          displayName,
          phoneNumber,
          pinCode,
          city: city ?? null,
          state: state ?? null,
          country: country ?? null,
          updatedAt: now,
        })
        .where(eq(profiles.email, email))
        .returning({
          email: profiles.email,
          displayName: profiles.displayName,
          phoneNumber: profiles.phoneNumber,
          pinCode: profiles.pinCode,
          city: profiles.city,
          state: profiles.state,
          country: profiles.country,
        });
      return NextResponse.json({ ok: true, profile: updated[0] });
    } else {
      // Create new profile
      const inserted = await db
        .insert(profiles)
        .values({
          email,
          displayName,
          phoneNumber,
          pinCode,
          city: city ?? null,
          state: state ?? null,
          country: country ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .returning({
          email: profiles.email,
          displayName: profiles.displayName,
          phoneNumber: profiles.phoneNumber,
          pinCode: profiles.pinCode,
          city: profiles.city,
          state: profiles.state,
          country: profiles.country,
        });
      return NextResponse.json({ ok: true, profile: inserted[0] }, { status: 201 });
    }
  } catch (e) {
    console.error("Signup profile creation error:", e);
    return NextResponse.json({ ok: false, error: "Failed to create profile" }, { status: 500 });
  }
}

