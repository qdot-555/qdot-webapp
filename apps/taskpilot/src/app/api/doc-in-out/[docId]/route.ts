import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/data/store";
import { documentRegister } from "@/db/schema";
import { getServerUser, getUserContext } from "@/lib/auth";

type RouteContext = { params: Promise<{ docId: string }> };

export async function DELETE(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const ctx = await getUserContext();
    const orgId = ctx?.activeWorkspace?.orgId;
    const { docId } = await context.params;

    await db
      .delete(documentRegister)
      .where(and(eq(documentRegister.id, docId), orgId ? eq(documentRegister.orgId, orgId) : undefined));

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Error deleting document record:", error);
    return NextResponse.json({ ok: false, error: "Failed to delete record" }, { status: 500 });
  }
}
