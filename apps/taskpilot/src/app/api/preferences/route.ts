import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { userPreferences } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { PatchPreferencesSchema } from "@/lib/preferences-schema";

/**
 * GET /api/preferences
 * Fetch current user's preferences
 */
export async function GET() {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [row] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, user.id))
      .limit(1);

    const preferences = (row?.preferences as Record<string, unknown>) ?? {};
    return NextResponse.json({ ok: true, preferences });
  } catch (error) {
    console.error("Error fetching preferences:", error);
    return NextResponse.json({ ok: false, error: "Failed to fetch preferences" }, { status: 500 });
  }
}

/**
 * PATCH /api/preferences
 * Update user preferences (merges with existing, does not replace)
 */
export async function PATCH(req: NextRequest) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parse = PatchPreferencesSchema.safeParse(json);
  if (!parse.success) {
    return NextResponse.json({ ok: false, error: parse.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  const patch = parse.data as Record<string, unknown>;

  try {
    const [existing] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, user.id))
      .limit(1);

    const now = new Date();

    if (existing) {
      // Deep merge: merge patch into existing preferences
      const current = (existing.preferences as Record<string, unknown>) ?? {};
      const merged = deepMerge(current, patch);

      const [updated] = await db
        .update(userPreferences)
        .set({ preferences: merged, updatedAt: now })
        .where(eq(userPreferences.userId, user.id))
        .returning();

      return NextResponse.json({ ok: true, preferences: updated?.preferences ?? merged });
    } else {
      const [inserted] = await db
        .insert(userPreferences)
        .values({
          userId: user.id,
          preferences: patch,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      return NextResponse.json({ ok: true, preferences: inserted?.preferences ?? patch });
    }
  } catch (error) {
    console.error("Error updating preferences:", error);
    return NextResponse.json({ ok: false, error: "Failed to update preferences" }, { status: 500 });
  }
}

/** Deep merge plain objects recursively (arrays / scalars replace). */
function deepMerge(
  base: Record<string, unknown>,
  patch: Record<string, unknown>
): Record<string, unknown> {
  const result = { ...base };
  for (const key of Object.keys(patch)) {
    const patchVal = patch[key];
    const baseVal = result[key];
    if (
      patchVal !== null &&
      typeof patchVal === "object" &&
      !Array.isArray(patchVal) &&
      baseVal !== null &&
      typeof baseVal === "object" &&
      !Array.isArray(baseVal)
    ) {
      result[key] = deepMerge(
        baseVal as Record<string, unknown>,
        patchVal as Record<string, unknown>
      );
    } else {
      result[key] = patchVal;
    }
  }
  return result;
}
