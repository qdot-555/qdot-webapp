import { NextRequest, NextResponse } from "next/server";
import { getUserContext } from "@/lib/auth";
import { deleteConversation, getOwnedConversation } from "@/lib/assistant/server";

type Ctx = { params: Promise<{ id: string }> };

/**
 * DELETE /api/assistant/conversations/[id]
 */
export async function DELETE(_req: NextRequest, context: Ctx) {
  const user = await getUserContext();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const owned = await getOwnedConversation(id, user.id);
  if (!owned) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  await deleteConversation(id, user.id);
  return NextResponse.json({ ok: true });
}
