import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth";
import { requireOrgChat } from "@/lib/chat/guard";
import { getThreadForUser, markThreadRead } from "@/lib/chat/server";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/chat/threads/[id]/read */
export async function POST(_req: NextRequest, context: Ctx) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const thread = await getThreadForUser(id, user.id);
  if (!thread) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  await markThreadRead(id, user.id);
  return NextResponse.json({ ok: true });
}
