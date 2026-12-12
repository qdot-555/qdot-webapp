import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import {
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";
import {
  isUuid,
  MAX_SEARCH_QUERY,
  rateLimitChatWrite,
  requireOrgChat,
} from "@/lib/chat/guard";
import { MAX_RECEIPT_IDS } from "@/lib/chat/rules";
import {
  ChatError,
  getThreadForSend,
  listMessages,
  markThreadRead,
  postMessage,
  resolveThreadAccess,
  searchMessages,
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
  if (!isUuid(id)) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  const access = await resolveThreadAccess(id, user.id);
  if (access.status !== "ok") {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  const q = req.nextUrl.searchParams.get("q");
  if (q !== null) {
    const limited = await rateLimitChatWrite(user.id, "search");
    if (limited) return limited;
    const trimmed = q.trim().slice(0, MAX_SEARCH_QUERY);
    const results = trimmed ? await searchMessages(id, trimmed) : [];
    return NextResponse.json({
      ok: true,
      query: trimmed,
      results,
    });
  }

  const beforeRaw = req.nextUrl.searchParams.get("before");
  if (beforeRaw !== null && !isUuid(beforeRaw)) {
    return NextResponse.json({ ok: false, error: "Invalid before cursor" }, { status: 400 });
  }
  const before = beforeRaw ?? undefined;

  const aroundRaw = req.nextUrl.searchParams.get("around");
  if (aroundRaw !== null && !isUuid(aroundRaw)) {
    return NextResponse.json({ ok: false, error: "Invalid around cursor" }, { status: 400 });
  }
  const around = aroundRaw ?? undefined;

  const markRead = req.nextUrl.searchParams.get("markRead") === "1";
  const receiptIdsRaw = req.nextUrl.searchParams.get("receiptIds");
  const hydrateIdsRaw = req.nextUrl.searchParams.get("hydrateIds");
  const extraMessageIds = receiptIdsRaw
    ? receiptIdsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(isUuid)
        .slice(0, MAX_RECEIPT_IDS)
    : undefined;
  const hydrateIds = hydrateIdsRaw
    ? hydrateIdsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(isUuid)
        .slice(0, MAX_RECEIPT_IDS)
    : undefined;

  const [listed] = await Promise.all([
    listMessages(id, {
      before,
      around,
      viewerId: user.id,
      orgId: access.thread.orgId,
      extraMessageIds,
      hydrateIds,
    }),
    markRead ? markThreadRead(id, user.id) : Promise.resolve(),
  ]);

  const {
    messages,
    hasMore,
    hasNewer = false,
    deliveries = {},
    hydrations = {},
  } = listed;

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
    ...(hasNewer ? { hasNewer: true } : {}),
    ...(Object.keys(deliveries).length > 0 ? { deliveries } : {}),
    ...(Object.keys(hydrations).length > 0 ? { hydrations } : {}),
  });
}

export async function POST(req: NextRequest, context: Ctx) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const limited = await rateLimit(`chat:post:${user.id}`, POST_RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests" },
      { status: 429, headers: rateLimitHeaders(limited, POST_RATE.limit) }
    );
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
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
    const { message, delivery } = await postMessage(id, user.id, parsed.data.body, {
      orgId: send.thread.orgId,
    });
    return NextResponse.json({
      ok: true,
      message: {
        id: message.id,
        threadId: message.threadId,
        authorUserId: message.authorUserId,
        body: message.body,
        createdAt: message.createdAt.toISOString(),
        deletedAt: null,
        delivery,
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
