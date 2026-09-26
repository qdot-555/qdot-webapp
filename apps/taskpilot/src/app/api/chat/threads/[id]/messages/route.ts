import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import {
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";
import { requireOrgChat } from "@/lib/chat/guard";
import {
  ChatError,
  getThreadForSend,
  listMessages,
  markThreadRead,
  postMessage,
  resolveThreadAccess,
} from "@/lib/chat/server";

const POST_RATE: RateLimitOptions = { limit: 60, windowMs: 60_000 };

const PostSchema = z.object({
  body: z.string().min(1).max(4000),
});

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/chat/threads/[id]/messages
 * POST /api/chat/threads/[id]/messages
 */
export async function GET(req: NextRequest, context: Ctx) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const access = await resolveThreadAccess(id, user.id);
  if (access.status !== "ok") {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  const before = req.nextUrl.searchParams.get("before") ?? undefined;
  const markRead = req.nextUrl.searchParams.get("markRead") === "1";
  const { messages, hasMore } = await listMessages(id, before);
  if (markRead) {
    await markThreadRead(id, user.id);
  }

  return NextResponse.json({
    ok: true,
    thread: {
      id: access.thread.id,
      orgId: access.thread.orgId,
      kind: access.thread.kind,
      title: access.thread.title,
      archived: access.archived,
    },
    messages,
    hasMore,
  });
}

export async function POST(req: NextRequest, context: Ctx) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const limited = rateLimit(`chat:post:${user.id}`, POST_RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests" },
      { status: 429, headers: rateLimitHeaders(limited, POST_RATE.limit) }
    );
  }

  const { id } = await context.params;
  const send = await getThreadForSend(id, user.id);
  if (!send.ok) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = PostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid body" }, { status: 400 });
  }

  try {
    const message = await postMessage(id, user.id, parsed.data.body);
    return NextResponse.json({
      ok: true,
      message: {
        id: message.id,
        threadId: message.threadId,
        authorUserId: message.authorUserId,
        body: message.body,
        createdAt: message.createdAt.toISOString(),
        deletedAt: null,
      },
    });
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
