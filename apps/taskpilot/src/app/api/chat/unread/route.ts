import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth";
import { countUnreadForUser } from "@/lib/chat/server";

/** GET /api/chat/unread — FAB badge count */
export async function GET() {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const count = await countUnreadForUser(user.id);
  return NextResponse.json({ ok: true, count });
}
