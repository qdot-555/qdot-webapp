import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { employeeProfiles } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

export async function GET(_req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId) return NextResponse.json({ ok: true, employeeProfile: null });

    const [profile] = await db
      .select()
      .from(employeeProfiles)
      .where(and(eq(employeeProfiles.userId, user.id), eq(employeeProfiles.orgId, orgId)))
      .limit(1);

    return NextResponse.json({ ok: true, employeeProfile: profile || null });
  } catch (error) {
    console.error("Error fetching employee profile:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch employee profile" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId) return NextResponse.json({ ok: false, error: "Organization required" }, { status: 400 });

    const body = await req.json();
    const [existing] = await db
      .select()
      .from(employeeProfiles)
      .where(and(eq(employeeProfiles.userId, user.id), eq(employeeProfiles.orgId, orgId)))
      .limit(1);

    let saved;
    if (existing) {
      [saved] = await db
        .update(employeeProfiles)
        .set({
          employeeCode: body.employeeCode || null,
          designation: body.designation || null,
          department: body.department || null,
          dateOfJoining: body.dateOfJoining ? new Date(body.dateOfJoining) : null,
          employmentType: body.employmentType || "full_time",
          emergencyContactName: body.emergencyContactName || null,
          emergencyContactPhone: body.emergencyContactPhone || null,
          bloodGroup: body.bloodGroup || null,
          updatedAt: new Date(),
        })
        .where(eq(employeeProfiles.id, existing.id))
        .returning();
    } else {
      [saved] = await db
        .insert(employeeProfiles)
        .values({
          userId: user.id,
          orgId,
          employeeCode: body.employeeCode || null,
          designation: body.designation || null,
          department: body.department || null,
          dateOfJoining: body.dateOfJoining ? new Date(body.dateOfJoining) : null,
          employmentType: body.employmentType || "full_time",
          emergencyContactName: body.emergencyContactName || null,
          emergencyContactPhone: body.emergencyContactPhone || null,
          bloodGroup: body.bloodGroup || null,
        })
        .returning();
    }

    return NextResponse.json({ ok: true, employeeProfile: saved });
  } catch (error) {
    console.error("Error updating employee profile:", error);
    return NextResponse.json({ ok: false, error: "Failed to update employee profile" }, { status: 500 });
  }
}
