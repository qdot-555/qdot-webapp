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

/**
 * GET /api/assistant/conversations — list current user's threads.
 * POST /api/assistant/conversations — create a new empty thread.
 */
export async function GET() {
  const ctx = await getUserContext();
  if (!ctx) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const conversations = await listConversations(ctx.id);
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
