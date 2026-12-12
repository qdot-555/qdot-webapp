import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser, getUserContext } from "@/lib/auth";
import {
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";
import { isUuid, requireOrgChat } from "@/lib/chat/guard";
import {
  ChatError,
  assertActiveMembers,
  canCreateThreads,
  createCustomerThread,
  createGroupThread,
  findOrCreateDm,
  getOrgMembership,
  listInboxForUser,
  listPortalCustomerOrgs,
} from "@/lib/chat/server";

const CREATE_RATE: RateLimitOptions = { limit: 30, windowMs: 60_000 };

const CreateSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("dm"),
    orgId: z.string().uuid(),
    otherUserId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("group"),
    orgId: z.string().uuid(),
    title: z.string().min(1).max(120),
    memberUserIds: z.array(z.string().uuid()).min(1).max(100),
  }),
  z.object({
    kind: z.literal("customer"),
    orgId: z.string().uuid(),
    customerId: z.string().uuid(),
    memberUserIds: z.array(z.string().uuid()).max(100).optional(),
  }),
]);

/**
 * GET /api/chat/threads — inbox for current user
 * POST /api/chat/threads — create DM / group / customer thread (staff only)
 */
export async function GET(req: NextRequest) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const orgIdRaw = req.nextUrl.searchParams.get("orgId");
  if (orgIdRaw !== null && !isUuid(orgIdRaw)) {
    return NextResponse.json({ ok: false, error: "Invalid orgId" }, { status: 400 });
  }
  const orgId = orgIdRaw ?? undefined;
  const portalMode = req.nextUrl.searchParams.get("portal") === "1";
  const archived = req.nextUrl.searchParams.get("archived") === "1";
  const kindParam = req.nextUrl.searchParams.get("kind");
  const kind =
    kindParam === "dm" || kindParam === "group" || kindParam === "customer"
      ? kindParam
      : undefined;

  let portalOrgs: Awaited<ReturnType<typeof listPortalCustomerOrgs>> = [];
  let activeOrgId: string | null = orgId ?? null;

  if (portalMode) {
    portalOrgs = await listPortalCustomerOrgs(user.id);
  } else if (!orgId) {
    const ctx = await getUserContext();
    activeOrgId = ctx?.activeWorkspace?.orgId ?? null;
  }

  const [threads, staffMembership] = await Promise.all([
    listInboxForUser(user.id, {
      orgId: portalMode ? undefined : activeOrgId ?? undefined,
      kind: portalMode ? "customer" : kind,
      archived,
      portalOrgIds: portalMode ? portalOrgs.map((o) => o.orgId) : undefined,
    }),
    !portalMode && activeOrgId
      ? getOrgMembership(user.id, activeOrgId)
      : Promise.resolve(null),
  ]);

  // Portal presence/inbox Realtime need an org: prefer first inbox thread, else first linked org.
  if (portalMode) {
    activeOrgId = threads[0]?.orgId ?? portalOrgs[0]?.orgId ?? null;
  }

  const membership = portalMode
    ? activeOrgId
      ? await getOrgMembership(user.id, activeOrgId)
      : null
    : staffMembership;
  const isStaff = !!membership;

  return NextResponse.json({
    ok: true,
    threads,
    meta: {
      isStaff,
      isPortal: portalMode || portalOrgs.length > 0,
      activeOrgId,
      portalOrgIds: portalMode ? portalOrgs.map((o) => o.orgId) : undefined,
      canCreate: isStaff && membership
        ? canCreateThreads(membership.role)
        : false,
    },
  });
}

export async function POST(req: NextRequest) {
  const disabled = requireOrgChat();
  if (disabled) return disabled;

  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const limited = await rateLimit(`chat:create:${user.id}`, CREATE_RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests" },
      { status: 429, headers: rateLimitHeaders(limited, CREATE_RATE.limit) }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = CreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid body" }, { status: 400 });
  }

  const data = parsed.data;
  const membership = await getOrgMembership(user.id, data.orgId);
  if (!membership || !canCreateThreads(membership.role)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    if (data.kind === "dm") {
      await assertActiveMembers(data.orgId, [user.id, data.otherUserId]);
      const thread = await findOrCreateDm(data.orgId, user.id, data.otherUserId);
      return NextResponse.json({ ok: true, thread: { id: thread.id, kind: thread.kind } });
    }

    if (data.kind === "group") {
      await assertActiveMembers(data.orgId, [user.id, ...data.memberUserIds]);
      const thread = await createGroupThread(
        data.orgId,
        user.id,
        data.title,
        data.memberUserIds
      );
      return NextResponse.json({ ok: true, thread: { id: thread.id, kind: thread.kind } });
    }

    await assertActiveMembers(data.orgId, [
      user.id,
      ...(data.memberUserIds ?? []),
    ]);
    const thread = await createCustomerThread(
      data.orgId,
      user.id,
      data.customerId,
      data.memberUserIds ?? []
    );
    return NextResponse.json({ ok: true, thread: { id: thread.id, kind: thread.kind } });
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
