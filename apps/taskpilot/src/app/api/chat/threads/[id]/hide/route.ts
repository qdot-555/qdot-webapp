import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import { isUuid, rateLimitChatWrite, requireOrgChat } from "@/lib/chat/guard";
import {
  hideThreadForUser,
  resolveThreadAccess,
  unhideThreadForUser,
} from "@/lib/chat/server";

const Body = z.object({
  hidden: z.boolean(),
});

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/chat/threads/[id]/hide — remove from / restore to this user's inbox */
export async function POST(req: NextRequest, context: Ctx) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimitChatWrite(user.id, "hide");
  if (limited) return limited;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid body" }, { status: 400 });
  }

  if (parsed.data.hidden) {
    const access = await resolveThreadAccess(id, user.id);
    if (access.status !== "ok") {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    await hideThreadForUser(id, user.id);
    return NextResponse.json({ ok: true, hidden: true });
  }

  const restored = await unhideThreadForUser(id, user.id);
  if (!restored) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, hidden: false });
}
