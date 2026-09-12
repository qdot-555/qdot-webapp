import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { orgTaskSettings } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

export async function GET(_req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    if (!orgId) return NextResponse.json({ ok: true, settings: null });

    let [settings] = await db
      .select()
      .from(orgTaskSettings)
      .where(eq(orgTaskSettings.orgId, orgId))
      .limit(1);

    if (!settings) {
      // Default fallback
      settings = {
        id: "",
        orgId,
        defaultPriority: "medium",
        defaultDueOffsetDays: 3,
        autoArchiveDoneDays: 30,
        allowMemberBoardCreation: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }

    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    console.error("Error fetching task settings:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch settings" }, { status: 500 });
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
      .from(orgTaskSettings)
      .where(eq(orgTaskSettings.orgId, orgId))
      .limit(1);

    let saved;
    if (existing) {
      [saved] = await db
        .update(orgTaskSettings)
        .set({
          defaultPriority: body.defaultPriority || "medium",
          defaultDueOffsetDays: parseInt(body.defaultDueOffsetDays ?? "3", 10),
          autoArchiveDoneDays: parseInt(body.autoArchiveDoneDays ?? "30", 10),
          allowMemberBoardCreation: body.allowMemberBoardCreation ?? true,
          updatedAt: new Date(),
        })
        .where(eq(orgTaskSettings.orgId, orgId))
        .returning();
    } else {
      [saved] = await db
        .insert(orgTaskSettings)
        .values({
          orgId,
          defaultPriority: body.defaultPriority || "medium",
          defaultDueOffsetDays: parseInt(body.defaultDueOffsetDays ?? "3", 10),
          autoArchiveDoneDays: parseInt(body.autoArchiveDoneDays ?? "30", 10),
          allowMemberBoardCreation: body.allowMemberBoardCreation ?? true,
        })
        .returning();
    }

    return NextResponse.json({ ok: true, settings: saved });
  } catch (error) {
    console.error("Error updating task settings:", error);
    return NextResponse.json({ ok: false, error: "Failed to update settings" }, { status: 500 });
  }
}
