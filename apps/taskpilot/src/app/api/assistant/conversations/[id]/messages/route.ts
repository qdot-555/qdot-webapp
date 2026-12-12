import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getUserContext } from "@/lib/auth";
import { isUuid } from "@/lib/files/http";
import {
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";
import {
  AssistantPayloadSchema,
  MAX_ASSISTANT_BODY,
  MAX_USER_BODY,
  payloadWithinSize,
  titleFromQuestion,
} from "@/lib/assistant/payload";
import {
  appendExchange,
  getOwnedConversation,
  listMessages,
  workspaceMismatch,
  type MessageStatus,
} from "@/lib/assistant/server";

const POST_RATE: RateLimitOptions = { limit: 60, windowMs: 60_000 };

const AppendSchema = z.object({
  clientExchangeId: z.string().uuid(),
  userBody: z.string().max(MAX_USER_BODY),
  assistantBody: z.string().max(MAX_ASSISTANT_BODY),
  payload: AssistantPayloadSchema.nullable().optional(),
  status: z
    .enum(["pending_plan", "running", "completed", "cancelled", "final", "failed"])
    .optional(),
});

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/assistant/conversations/[id]/messages
 * POST /api/assistant/conversations/[id]/messages
 */
export async function GET(req: NextRequest, context: Ctx) {
  const user = await getUserContext();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const owned = await getOwnedConversation(id, user.id);
  if (!owned) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  // Ignored unless it is a message id, so a bad cursor reads the newest page
  // rather than failing the query.
  const cursor = req.nextUrl.searchParams.get("before");
  const before = isUuid(cursor) ? cursor : undefined;
  const messages = await listMessages(id, { before });

  return NextResponse.json({
    ok: true,
    conversation: {
      id: owned.id,
      workspaceId: owned.workspaceId,
      title: owned.title,
    },
    messages: messages.map(serializeMessage),
  });
}

export async function POST(req: NextRequest, context: Ctx) {
  const user = await getUserContext();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const limited = await rateLimit(`assistant:messages:${user.id}`, POST_RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests" },
      { status: 429, headers: rateLimitHeaders(limited, POST_RATE.limit) }
    );
  }

  const { id } = await context.params;
  const owned = await getOwnedConversation(id, user.id);
  if (!owned) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }
  // A chat belongs to the workspace it was started in. A tab that missed a
  // switch made in another tab would otherwise save answers and plans worked
  // out in the new workspace into the old one's chat. With no workspace active
  // there is nothing it belongs to now — refused the same way Confirm is.
  const mismatch = workspaceMismatch(owned.workspaceId, user.activeWorkspace?.id);
  if (mismatch) return NextResponse.json(mismatch, { status: 409 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = AppendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid body", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (data.payload && !payloadWithinSize(data.payload)) {
    return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 400 });
  }

  const status = (data.status ?? "final") as MessageStatus;
  const { userMessage, assistantMessage } = await appendExchange({
    conversationId: id,
    clientExchangeId: data.clientExchangeId,
    userBody: data.userBody,
    assistantBody: data.assistantBody,
    payload: data.payload ?? null,
    status,
    titleIfEmpty: titleFromQuestion(data.userBody),
  });

  return NextResponse.json({
    ok: true,
    userMessage: serializeMessage(userMessage),
    assistantMessage: serializeMessage(assistantMessage),
  });
}

function serializeMessage(m: {
  id: string;
  role: string;
  body: string;
  payload: unknown;
  status: string;
  planExpiresAt: Date | null;
  clientExchangeId: string;
  createdAt: Date;
}) {
  return {
    id: m.id,
    role: m.role,
    body: m.body,
    payload: m.payload,
    status: m.status,
    planExpiresAt: m.planExpiresAt?.toISOString() ?? null,
    clientExchangeId: m.clientExchangeId,
    createdAt: m.createdAt.toISOString(),
  };
}
