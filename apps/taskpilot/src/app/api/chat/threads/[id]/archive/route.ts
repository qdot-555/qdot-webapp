import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import { isUuid, rateLimitChatWrite, requireOrgChat } from "@/lib/chat/guard";
import { getThreadForUser, setThreadArchived } from "@/lib/chat/server";

const Body = z.object({
  archived: z.boolean(),
});

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/chat/threads/[id]/archive */
export async function POST(req: NextRequest, context: Ctx) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimitChatWrite(user.id, "archive");
  if (limited) return limited;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  const thread = await getThreadForUser(id, user.id);
  if (!thread) {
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

  await setThreadArchived(id, user.id, parsed.data.archived);
  return NextResponse.json({ ok: true, archived: parsed.data.archived });
}
