import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import {
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";
import { isUuid, requireOrgChat } from "@/lib/chat/guard";
import {
  assertOrgChatPresenceAccess,
  listVisibleOnlineUserIds,
  resolveOrgChatPresenceAccess,
  touchOrgChatPresence,
} from "@/lib/chat/server";

const HEARTBEAT_RATE: RateLimitOptions = { limit: 40, windowMs: 60_000 };
const Body = z.object({
  orgId: z.string().uuid(),
  portal: z.boolean().optional(),
});

/** GET /api/chat/presence?orgId= — online user IDs the caller may see. */
export async function GET(req: NextRequest) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const orgId = req.nextUrl.searchParams.get("orgId");
  const portal = req.nextUrl.searchParams.get("portal") === "1";
  if (!isUuid(orgId)) {
    return NextResponse.json({ ok: false, error: "Valid orgId required" }, { status: 400 });
  }

  const access = await resolveOrgChatPresenceAccess(user.id, orgId, portal);
  if (!access.allowed) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  const userIds = await listVisibleOnlineUserIds(user.id, orgId, access.asPortal);
  return NextResponse.json({ ok: true, ready: true, userIds });
}

/** POST /api/chat/presence — membership-gated heartbeat. */
export async function POST(req: NextRequest) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const limited = await rateLimit(`chat:presence:${user.id}`, HEARTBEAT_RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests" },
      { status: 429, headers: rateLimitHeaders(limited, HEARTBEAT_RATE.limit) }
    );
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

  const portal =
    parsed.data.portal === true ||
    req.nextUrl.searchParams.get("portal") === "1";
  const allowed = await assertOrgChatPresenceAccess(
    user.id,
    parsed.data.orgId,
    portal
  );
  if (!allowed) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  await touchOrgChatPresence(user.id, parsed.data.orgId);
  return NextResponse.json({ ok: true });
}
