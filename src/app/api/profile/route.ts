import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { eq } from "drizzle-orm";

const PatchSchema = z.object({
  displayName: z.string().min(1, "Name is required").max(100),
  jobTitle: z.string().max(100).optional().nullable(),
  department: z.string().max(100).optional().nullable(),
  phoneNumber: z.string().max(20).optional().nullable(),
  bio: z.string().max(500).optional().nullable(),
  avatarUrl: z.string().url().max(500).optional().nullable().or(z.literal("")),
});

export async function GET() {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const row = (
      await db
        .select({
          email: profiles.email,
          displayName: profiles.displayName,
          jobTitle: profiles.jobTitle,
          department: profiles.department,
          phoneNumber: profiles.phoneNumber,
          bio: profiles.bio,
          avatarUrl: profiles.avatarUrl,
          createdAt: profiles.createdAt,
          updatedAt: profiles.updatedAt,
        })
        .from(profiles)
        .where(eq(profiles.email, user.email))
        .limit(1)
    )[0];

    const profile = row ?? {
      email: user.email,
      displayName: "",
      jobTitle: "",
      department: "",
      phoneNumber: "",
      bio: "",
      avatarUrl: "",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    return NextResponse.json({ ok: true, profile });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.email) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = PatchSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json({ ok: false, error: parse.error.message }, { status: 400 });
  }

  const { displayName, jobTitle, department, phoneNumber, bio, avatarUrl } = parse.data;

  try {
    const existing = (
      await db
        .select({ email: profiles.email })
        .from(profiles)
        .where(eq(profiles.email, user.email))
        .limit(1)
    )[0];

    const now = new Date();
    const updateData = {
      displayName,
      jobTitle: jobTitle ?? null,
      department: department ?? null,
      phoneNumber: phoneNumber ?? null,
      bio: bio ?? null,
      avatarUrl: avatarUrl ?? null,
      updatedAt: now,
    };

    const returnFields = {
      email: profiles.email,
      displayName: profiles.displayName,
      jobTitle: profiles.jobTitle,
      department: profiles.department,
      phoneNumber: profiles.phoneNumber,
      bio: profiles.bio,
      avatarUrl: profiles.avatarUrl,
      createdAt: profiles.createdAt,
      updatedAt: profiles.updatedAt,
    };

    if (existing) {
      const updated = await db
        .update(profiles)
        .set(updateData)
        .where(eq(profiles.email, user.email))
        .returning(returnFields);
      return NextResponse.json({ ok: true, profile: updated[0] });
    } else {
      const inserted = await db
        .insert(profiles)
        .values({ email: user.email, ...updateData, createdAt: now })
        .returning(returnFields);
      return NextResponse.json({ ok: true, profile: inserted[0] });
    }
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}

