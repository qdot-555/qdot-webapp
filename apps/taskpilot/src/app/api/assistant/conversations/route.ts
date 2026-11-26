import { NextRequest, NextResponse } from "next/server";
import { getUserContext } from "@/lib/auth";
import { isUuid } from "@/lib/files/http";
import { HISTORY_FULL } from "@/lib/assistant/payload";
import {
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";
import {
  ConversationCapError,
  createConversation,
  listConversations,
} from "@/lib/assistant/server";

const CREATE_RATE: RateLimitOptions = { limit: 20, windowMs: 60_000 };

/**
 * GET /api/assistant/conversations — the current user's threads in the active
 * workspace, a page at a time (`?before=<id of the last one shown>`).
 * POST /api/assistant/conversations — create a new empty thread.
 */
export async function GET(req: NextRequest) {
  const ctx = await getUserContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  // Chats belong to a workspace and can only be made in one, so with none
  // active there is no History to show — not every workspace's mixed together.
  if (!ctx.activeWorkspace) return NextResponse.json({ ok: true, conversations: [] });

  const cursor = req.nextUrl.searchParams.get("before");
  const conversations = await listConversations(ctx.id, {
    workspaceId: ctx.activeWorkspace.id,
    before: isUuid(cursor) ? cursor : undefined,
  });
  return NextResponse.json({
    ok: true,
    conversations: conversations.map((c) => ({
      id: c.id,
      workspaceId: c.workspaceId,
      title: c.title,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const ctx = await getUserContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!ctx.activeWorkspace) {
    return NextResponse.json(
      { ok: false, error: "No active workspace" },
      { status: 400 }
    );
  }

  const limited = rateLimit(`assistant:create:${ctx.id}`, CREATE_RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests" },
      { status: 429, headers: rateLimitHeaders(limited, CREATE_RATE.limit) }
    );
  }

  try {
    const conversation = await createConversation(ctx.id, ctx.activeWorkspace.id);
    return NextResponse.json({
      ok: true,
      conversation: {
        id: conversation.id,
        workspaceId: conversation.workspaceId,
        title: conversation.title,
        createdAt: conversation.createdAt.toISOString(),
        updatedAt: conversation.updatedAt.toISOString(),
      },
    });
  } catch (e) {
    if (e instanceof ConversationCapError) {
      return NextResponse.json(
        // `code` is what the client reads; the message is for people.
        { ok: false, error: e.message, code: HISTORY_FULL },
        { status: 400 }
      );
    }
    throw e;
  }
}
