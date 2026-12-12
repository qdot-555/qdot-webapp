import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth";
import { isUuid, rateLimitChatWrite, requireOrgChat } from "@/lib/chat/guard";
import {
  ChatError,
  deleteMessageForAuthor,
  getThreadForUser,
} from "@/lib/chat/server";

type Ctx = { params: Promise<{ id: string; messageId: string }> };

/** DELETE /api/chat/threads/[id]/messages/[messageId] — author tombstone */
export async function DELETE(_req: NextRequest, context: Ctx) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const limited = await rateLimitChatWrite(user.id, "delete-message");
  if (limited) return limited;

  const { id, messageId } = await context.params;
  if (!isUuid(id) || !isUuid(messageId)) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  const thread = await getThreadForUser(id, user.id);
  if (!thread) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  try {
    await deleteMessageForAuthor(id, messageId, user.id);
    return NextResponse.json({ ok: true, deleted: true });
  } catch (e) {
    if (e instanceof ChatError) {
      return NextResponse.json(
        { ok: false, error: e.message },
        { status: e.status }
      );
    }
    throw e;
  }
}
