import { NextRequest, NextResponse } from "next/server";
import { getUserContext } from "@/lib/auth";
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  const cursor = req.nextUrl.searchParams.get("before");
  const conversations = await listConversations(ctx.id, {
    workspaceId: ctx.activeWorkspace?.id,
    before: cursor && UUID.test(cursor) ? cursor : undefined,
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
    latestId: conversations[0]?.id ?? null,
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
        { ok: false, error: e.message },
        { status: 400 }
      );
    }
    throw e;
  }
}
