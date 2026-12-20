import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/data/store";
import {
  customers,
  memberships,
  notifications,
  orgChatMessages,
  orgChatMessageReceipts,
  orgChatParticipants,
  orgChatPresence,
  orgChatThreads,
  profiles,
} from "@/db/schema";
import { createNotifications } from "@/lib/notifications/create";

import type {
  ChatKind,
  InboxThread,
  MessageDelivery,
  ParticipantKind,
} from "./types";
import {
  CHAT_NOTIFICATION_BODY,
  CHAT_NOTIFICATION_REDACTED,
  DELETED_MESSAGE_LABEL,
  PRESENCE_TTL_MS,
  aggregateMessageDelivery,
  deliveryFromEligibleReceiptRows,
  intersectIds,
  MAX_MESSAGE_BODY,
  MAX_MESSAGES_PAGE,
  MAX_RECEIPT_IDS,
  MAX_THREADS,
  canCreateThreads,
  chronologicalPage,
  dmPairKey,
  isUnreadThread,
  tombstoneBody,
} from "./rules";

export type { ChatKind, InboxThread, MessageDelivery, ParticipantKind };
export {
  MAX_MESSAGE_BODY,
  MAX_MESSAGES_PAGE,
  MAX_RECEIPT_IDS,
  MAX_THREADS,
  canCreateThreads,
  dmPairKey,
};

export class ChatError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ChatError";
    this.status = status;
  }
}

export type ThreadAccess =
  | { status: "ok"; thread: typeof orgChatThreads.$inferSelect; archived: boolean }
  | { status: "missing" }
  | { status: "hidden" }
  | { status: "revoked" };

export async function getOrgMembership(
  userId: string,
  orgId: string
): Promise<{ role: string; status: string } | null> {
  const [row] = await db
    .select({ role: memberships.role, status: memberships.status })
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.orgId, orgId),
        eq(memberships.status, "active")
      )
    )
    .limit(1);
  return row ?? null;
}

export async function listPortalCustomerOrgs(userId: string) {
  return db
    .select({
      customerId: customers.id,
      orgId: customers.orgId,
      customerName: customers.customerName,
    })
    .from(customers)
    .where(and(eq(customers.userId, userId), isNull(customers.removedAt)));
}

async function isEligibleParticipant(opts: {
  userId: string;
  orgId: string;
  participantKind: string;
  customerId: string | null;
}): Promise<boolean> {
  if (opts.participantKind === "customer") {
    if (!opts.customerId) return false;
    const [row] = await db
      .select({ id: customers.id })
      .from(customers)
      .where(
        and(
          eq(customers.id, opts.customerId),
          eq(customers.orgId, opts.orgId),
          eq(customers.userId, opts.userId),
          isNull(customers.removedAt)
        )
      )
      .limit(1);
    return !!row;
  }
  const membership = await getOrgMembership(opts.userId, opts.orgId);
  return !!membership;
}

/** Batch-check participant eligibility in at most 2 parallel queries (no N+1). */
async function batchEligibleParticipantIds(
  orgId: string,
  participants: Array<{
    userId: string;
    participantKind: string;
    customerId: string | null;
  }>
): Promise<Set<string>> {
  if (participants.length === 0) return new Set();
  const memberUserIds: string[] = [];
  const customerChecks: Array<{ userId: string; customerId: string }> = [];

  for (const p of participants) {
    if (p.participantKind === "customer") {
      if (p.customerId) {
        customerChecks.push({ userId: p.userId, customerId: p.customerId });
      }
    } else {
      memberUserIds.push(p.userId);
    }
  }

  const [activeMembers, activeCustomers] = await Promise.all([
    memberUserIds.length > 0
      ? db
          .select({ userId: memberships.userId })
          .from(memberships)
          .where(
            and(
              eq(memberships.orgId, orgId),
              eq(memberships.status, "active"),
              inArray(memberships.userId, memberUserIds)
            )
          )
      : Promise.resolve([] as { userId: string }[]),
    customerChecks.length > 0
      ? db
          .select({ id: customers.id, userId: customers.userId })
          .from(customers)
          .where(
            and(
              eq(customers.orgId, orgId),
              isNull(customers.removedAt),
              inArray(
                customers.id,
                customerChecks.map((c) => c.customerId)
              )
            )
          )
      : Promise.resolve([] as { id: string; userId: string | null }[]),
  ]);

  const eligible = new Set<string>();
  for (const m of activeMembers) eligible.add(m.userId);
  const customerUserById = new Map(activeCustomers.map((c) => [c.id, c.userId]));
  for (const c of customerChecks) {
    if (customerUserById.get(c.customerId) === c.userId) {
      eligible.add(c.userId);
    }
  }
  return eligible;
}

export async function resolveThreadAccess(
  threadId: string,
  userId: string
): Promise<ThreadAccess> {
  const [row] = await db
    .select({
      thread: orgChatThreads,
      hiddenAt: orgChatParticipants.hiddenAt,
      archivedAt: orgChatParticipants.archivedAt,
      participantKind: orgChatParticipants.participantKind,
      customerId: orgChatParticipants.customerId,
    })
    .from(orgChatThreads)
    .innerJoin(
      orgChatParticipants,
      and(
        eq(orgChatParticipants.threadId, orgChatThreads.id),
        eq(orgChatParticipants.userId, userId)
      )
    )
    .where(eq(orgChatThreads.id, threadId))
    .limit(1);

  if (!row) return { status: "missing" };
  if (row.hiddenAt) return { status: "hidden" };

  const eligible = await isEligibleParticipant({
    userId,
    orgId: row.thread.orgId,
    participantKind: row.participantKind,
    customerId: row.customerId,
  });
  if (!eligible) return { status: "revoked" };
  return {
    status: "ok",
    thread: row.thread,
    archived: !!row.archivedAt,
  };
}

/** GET-by-id: hidden / missing / revoked all look like 404. */
export async function getThreadForUser(threadId: string, userId: string) {
  const access = await resolveThreadAccess(threadId, userId);
  return access.status === "ok" ? access.thread : null;
}

export async function getThreadForSend(threadId: string, userId: string) {
  const access = await resolveThreadAccess(threadId, userId);
  if (access.status === "ok") return { ok: true as const, thread: access.thread };
  return { ok: false as const, status: 404 as const };
}

async function loadParticipants(threadIds: string[]) {
  if (threadIds.length === 0) return [];
  return db
    .select({
      threadId: orgChatParticipants.threadId,
      userId: orgChatParticipants.userId,
      participantKind: orgChatParticipants.participantKind,
      customerId: orgChatParticipants.customerId,
      lastReadAt: orgChatParticipants.lastReadAt,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
    })
    .from(orgChatParticipants)
    .leftJoin(profiles, eq(profiles.userId, orgChatParticipants.userId))
    .where(inArray(orgChatParticipants.threadId, threadIds));
}

export async function listInboxForUser(
  userId: string,
  opts?: {
    orgId?: string;
    kind?: ChatKind;
    archived?: boolean;
    portalOrgIds?: string[];
  }
): Promise<InboxThread[]> {
  const staffOrgId =
    opts?.orgId && !opts?.portalOrgIds ? opts.orgId : undefined;

  // Staff org-scoped inbox: one membership check up front (skip portal lookup).
  if (staffOrgId) {
    const membership = await getOrgMembership(userId, staffOrgId);
    if (!membership) return [];
  }

  const conditions = [
    eq(orgChatParticipants.userId, userId),
    isNull(orgChatParticipants.hiddenAt),
    opts?.archived
      ? isNotNull(orgChatParticipants.archivedAt)
      : isNull(orgChatParticipants.archivedAt),
  ];
  if (staffOrgId) conditions.push(eq(orgChatThreads.orgId, staffOrgId));
  if (opts?.kind) conditions.push(eq(orgChatThreads.kind, opts.kind));
  if (opts?.portalOrgIds) {
    if (opts.portalOrgIds.length === 0) return [];
    conditions.push(inArray(orgChatThreads.orgId, opts.portalOrgIds));
  }

  const rows = await db
    .select({
      id: orgChatThreads.id,
      orgId: orgChatThreads.orgId,
      kind: orgChatThreads.kind,
      title: orgChatThreads.title,
      lastMessageAt: orgChatThreads.lastMessageAt,
      updatedAt: orgChatThreads.updatedAt,
      lastReadAt: orgChatParticipants.lastReadAt,
      archivedAt: orgChatParticipants.archivedAt,
      myKind: orgChatParticipants.participantKind,
      myCustomerId: orgChatParticipants.customerId,
    })
    .from(orgChatParticipants)
    .innerJoin(
      orgChatThreads,
      eq(orgChatThreads.id, orgChatParticipants.threadId)
    )
    .where(and(...conditions))
    .orderBy(desc(orgChatThreads.lastMessageAt), desc(orgChatThreads.updatedAt))
    .limit(MAX_THREADS);

  if (rows.length === 0) return [];

  const needsPortalCheck = rows.some((r) => r.myKind === "customer");
  const needsMemberOrgs =
    !staffOrgId &&
    !opts?.portalOrgIds &&
    rows.some((r) => r.myKind === "member");

  const [portalCustomers, memberOrgs] = await Promise.all([
    needsPortalCheck ? listPortalCustomerOrgs(userId) : Promise.resolve([]),
    needsMemberOrgs
      ? db
          .select({ orgId: memberships.orgId })
          .from(memberships)
          .where(
            and(eq(memberships.userId, userId), eq(memberships.status, "active"))
          )
      : Promise.resolve([] as { orgId: string }[]),
  ]);
  const linkedCustomerIds = new Set(
    opts?.portalOrgIds
      ? portalCustomers
          .filter((c) => opts.portalOrgIds!.includes(c.orgId))
          .map((c) => c.customerId)
      : portalCustomers.map((c) => c.customerId)
  );
  const memberOrgSet = new Set(memberOrgs.map((r) => r.orgId));

  // Portal mode already scoped orgs; still require a live customer link.
  // Staff org mode: membership already verified — keep member rows.
  const visible = rows.filter((r) => {
    if (r.myKind === "customer") {
      return !!r.myCustomerId && linkedCustomerIds.has(r.myCustomerId);
    }
    if (staffOrgId) return true;
    if (opts?.portalOrgIds) return false;
    return memberOrgSet.has(r.orgId);
  });

  if (visible.length === 0) return [];

  const threadIds = visible.map((t) => t.id);
  const [parts, previewResult] = await Promise.all([
    loadParticipants(threadIds),
    db.execute<{
      thread_id: string;
      body: string;
      deleted_at: Date | string | null;
    }>(sql`
      SELECT DISTINCT ON (thread_id)
        thread_id,
        body,
        deleted_at
      FROM org_chat_messages
      WHERE thread_id IN (${sql.join(
        threadIds.map((id) => sql`${id}::uuid`),
        sql`, `
      )})
      ORDER BY thread_id, created_at DESC, id DESC
    `),
  ]);

  const partsByThread = new Map<string, typeof parts>();
  for (const p of parts) {
    const list = partsByThread.get(p.threadId) ?? [];
    list.push(p);
    partsByThread.set(p.threadId, list);
  }

  const previewList = (
    Array.isArray(previewResult)
      ? previewResult
      : ((previewResult as { rows?: unknown }).rows ?? [])
  ) as Array<{
    thread_id: string;
    body: string;
    deleted_at: Date | string | null;
  }>;
  const previews = new Map<string, string>();
  for (const row of previewList) {
    previews.set(
      row.thread_id,
      row.deleted_at ? DELETED_MESSAGE_LABEL : row.body
    );
  }

  return visible.map((t) => {
    const plist = partsByThread.get(t.id) ?? [];
    return {
      id: t.id,
      orgId: t.orgId,
      kind: t.kind as ChatKind,
      title: t.title,
      lastMessageAt: t.lastMessageAt?.toISOString() ?? null,
      updatedAt: t.updatedAt.toISOString(),
      unread: isUnreadThread(t.lastMessageAt, t.lastReadAt),
      preview: previews.get(t.id) ?? null,
      archived: !!t.archivedAt,
      participants: plist.map((p) => ({
        userId: p.userId,
        participantKind: p.participantKind as ParticipantKind,
        customerId: p.customerId,
        displayName: p.displayName,
        avatarUrl: p.avatarUrl,
      })),
    };
  });
}

async function restoreVisibleForUser(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db,
  threadId: string,
  userId: string
) {
  await tx
    .update(orgChatParticipants)
    .set({ hiddenAt: null })
    .where(
      and(
        eq(orgChatParticipants.threadId, threadId),
        eq(orgChatParticipants.userId, userId)
      )
    );
}

export async function findOrCreateDm(
  orgId: string,
  creatorUserId: string,
  otherUserId: string
) {
  if (creatorUserId === otherUserId) {
    throw new ChatError("Cannot DM yourself", 400);
  }
  const key = dmPairKey(creatorUserId, otherUserId);

  const [existing] = await db
    .select()
    .from(orgChatThreads)
    .where(
      and(eq(orgChatThreads.orgId, orgId), eq(orgChatThreads.dmPairKey, key))
    )
    .limit(1);
  if (existing) {
    await restoreVisibleForUser(db, existing.id, creatorUserId);
    return existing;
  }

  try {
    return await db.transaction(async (tx) => {
      const [thread] = await tx
        .insert(orgChatThreads)
        .values({
          orgId,
          kind: "dm",
          dmPairKey: key,
          createdByUserId: creatorUserId,
        })
        .returning();

      await tx.insert(orgChatParticipants).values([
        {
          threadId: thread.id,
          userId: creatorUserId,
          participantKind: "member",
        },
        {
          threadId: thread.id,
          userId: otherUserId,
          participantKind: "member",
        },
      ]);
      return thread;
    });
  } catch {
    const [again] = await db
      .select()
      .from(orgChatThreads)
      .where(
        and(eq(orgChatThreads.orgId, orgId), eq(orgChatThreads.dmPairKey, key))
      )
      .limit(1);
    if (again) {
      await restoreVisibleForUser(db, again.id, creatorUserId);
      return again;
    }
    throw new ChatError("Could not create DM", 500);
  }
}

export async function createGroupThread(
  orgId: string,
  creatorUserId: string,
  title: string,
  memberUserIds: string[]
) {
  const unique = Array.from(new Set([creatorUserId, ...memberUserIds]));
  if (unique.length < 2) {
    throw new ChatError("Group needs at least two members", 400);
  }
  if (!title.trim()) {
    throw new ChatError("Group title is required", 400);
  }

  return db.transaction(async (tx) => {
    const [thread] = await tx
      .insert(orgChatThreads)
      .values({
        orgId,
        kind: "group",
        title: title.trim().slice(0, 120),
        createdByUserId: creatorUserId,
      })
      .returning();

    await tx.insert(orgChatParticipants).values(
      unique.map((userId) => ({
        threadId: thread.id,
        userId,
        participantKind: "member" as const,
      }))
    );
    return thread;
  });
}

export async function createCustomerThread(
  orgId: string,
  creatorUserId: string,
  customerId: string,
  memberUserIds: string[]
) {
  const [customer] = await db
    .select()
    .from(customers)
    .where(
      and(
        eq(customers.id, customerId),
        eq(customers.orgId, orgId),
        isNull(customers.removedAt)
      )
    )
    .limit(1);

  if (!customer) throw new ChatError("Customer not found", 404);
  if (!customer.userId) {
    throw new ChatError(
      "This customer has no portal login yet. Invite them to the portal first.",
      400
    );
  }

  const members = Array.from(new Set([creatorUserId, ...memberUserIds]));

  const attachExisting = async (
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
    existing: typeof orgChatThreads.$inferSelect
  ) => {
    await tx
      .insert(orgChatParticipants)
      .values({
        threadId: existing.id,
        userId: creatorUserId,
        participantKind: "member",
      })
      .onConflictDoNothing({
        target: [orgChatParticipants.threadId, orgChatParticipants.userId],
      });
    await restoreVisibleForUser(tx, existing.id, creatorUserId);
    return existing;
  };

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: orgChatThreads.id,
          orgId: orgChatThreads.orgId,
          kind: orgChatThreads.kind,
          title: orgChatThreads.title,
          dmPairKey: orgChatThreads.dmPairKey,
          createdByUserId: orgChatThreads.createdByUserId,
          createdAt: orgChatThreads.createdAt,
          updatedAt: orgChatThreads.updatedAt,
          lastMessageAt: orgChatThreads.lastMessageAt,
        })
        .from(orgChatParticipants)
        .innerJoin(orgChatThreads, eq(orgChatParticipants.threadId, orgChatThreads.id))
        .where(
          and(
            eq(orgChatThreads.orgId, orgId),
            eq(orgChatThreads.kind, "customer"),
            eq(orgChatParticipants.customerId, customerId)
          )
        )
        .limit(1);

      if (existing) return attachExisting(tx, existing);

      const [thread] = await tx
        .insert(orgChatThreads)
        .values({
          orgId,
          kind: "customer",
          title: customer.customerName,
          createdByUserId: creatorUserId,
        })
        .returning();

      await tx.insert(orgChatParticipants).values([
        ...members.map((userId) => ({
          threadId: thread.id,
          userId,
          participantKind: "member" as const,
        })),
        {
          threadId: thread.id,
          userId: customer.userId!,
          participantKind: "customer" as const,
          customerId: customer.id,
        },
      ]);
      return thread;
    });
  } catch (error) {
    const [again] = await db
      .select({
        id: orgChatThreads.id,
        orgId: orgChatThreads.orgId,
        kind: orgChatThreads.kind,
        title: orgChatThreads.title,
        dmPairKey: orgChatThreads.dmPairKey,
        createdByUserId: orgChatThreads.createdByUserId,
        createdAt: orgChatThreads.createdAt,
        updatedAt: orgChatThreads.updatedAt,
        lastMessageAt: orgChatThreads.lastMessageAt,
      })
      .from(orgChatParticipants)
      .innerJoin(orgChatThreads, eq(orgChatParticipants.threadId, orgChatThreads.id))
      .where(
        and(
          eq(orgChatThreads.orgId, orgId),
          eq(orgChatThreads.kind, "customer"),
          eq(orgChatParticipants.customerId, customerId)
        )
      )
      .limit(1);
    if (again) {
      await restoreVisibleForUser(db, again.id, creatorUserId);
      return again;
    }
    console.error("[chat] createCustomerThread transaction failed:", error);
    throw new ChatError("Could not start customer chat", 500);
  }
}

const messageSelect = {
  id: orgChatMessages.id,
  threadId: orgChatMessages.threadId,
  authorUserId: orgChatMessages.authorUserId,
  body: orgChatMessages.body,
  createdAt: orgChatMessages.createdAt,
  deletedAt: orgChatMessages.deletedAt,
  displayName: profiles.displayName,
  avatarUrl: profiles.avatarUrl,
};

export type ListMessagesOpts = {
  before?: string;
  /** Load a chronological window centered around a target message id. */
  around?: string;
  viewerId?: string;
  /** Known thread orgId — skips redundant org_chat_threads lookup. */
  orgId?: string;
  /** Own-message ids outside the page that still need delivery ticks. */
  extraMessageIds?: string[];
  /** Any held message ids to refresh body/deletedAt (tombstones outside newest page). */
  hydrateIds?: string[];
};

async function touchThreadUpdatedAt(threadId: string) {
  await db
    .update(orgChatThreads)
    .set({ updatedAt: new Date() })
    .where(eq(orgChatThreads.id, threadId));
}

/** Peer user ids still eligible to count toward delivery / read ticks. */
async function listEligiblePeerUserIds(
  threadId: string,
  excludeUserId: string,
  knownOrgId?: string
): Promise<Set<string>> {
  let orgId = knownOrgId;
  const peersPromise = db
    .select({
      userId: orgChatParticipants.userId,
      participantKind: orgChatParticipants.participantKind,
      customerId: orgChatParticipants.customerId,
    })
    .from(orgChatParticipants)
    .where(
      and(
        eq(orgChatParticipants.threadId, threadId),
        ne(orgChatParticipants.userId, excludeUserId)
      )
    );

  const [peers, threadRow] = await Promise.all([
    peersPromise,
    orgId
      ? Promise.resolve(null)
      : db
          .select({ orgId: orgChatThreads.orgId })
          .from(orgChatThreads)
          .where(eq(orgChatThreads.id, threadId))
          .limit(1)
          .then((rows) => rows[0] ?? null),
  ]);

  if (!orgId) orgId = threadRow?.orgId;
  if (!orgId || peers.length === 0) return new Set();

  return batchEligibleParticipantIds(orgId, peers);
}

/**
 * Resolve delivery for viewer-authored message ids in a thread.
 * Extra ids are filtered to this thread + author=viewer (max {@link MAX_RECEIPT_IDS}).
 * Revoked peers do not block read ticks.
 */
async function deliveriesForOwnMessages(
  threadId: string,
  viewerId: string,
  pageOwnIds: string[],
  extraMessageIds?: string[],
  orgId?: string
): Promise<{
  deliveryByMessage: Map<string, MessageDelivery>;
  extraDeliveries: Record<string, MessageDelivery | null>;
}> {
  const pageOwn = new Set(pageOwnIds);
  const enrichIds = new Set(pageOwnIds);

  if (extraMessageIds?.length) {
    const candidates = [
      ...new Set(
        extraMessageIds.filter(
          (id) => typeof id === "string" && id.length > 0 && !pageOwn.has(id)
        )
      ),
    ].slice(0, MAX_RECEIPT_IDS);
    if (candidates.length > 0) {
      const owned = await db
        .select({ id: orgChatMessages.id })
        .from(orgChatMessages)
        .where(
          and(
            eq(orgChatMessages.threadId, threadId),
            eq(orgChatMessages.authorUserId, viewerId),
            inArray(orgChatMessages.id, candidates)
          )
        );
      for (const row of owned) enrichIds.add(row.id);
    }
  }

  const deliveryByMessage = new Map<string, MessageDelivery>();
  if (enrichIds.size === 0) {
    return { deliveryByMessage, extraDeliveries: {} };
  }

  const ids = [...enrichIds];
  const [receipts, eligiblePeers] = await Promise.all([
    db
      .select({
        messageId: orgChatMessageReceipts.messageId,
        userId: orgChatMessageReceipts.userId,
        deliveredAt: orgChatMessageReceipts.deliveredAt,
        readAt: orgChatMessageReceipts.readAt,
      })
      .from(orgChatMessageReceipts)
      .where(inArray(orgChatMessageReceipts.messageId, ids)),
    listEligiblePeerUserIds(threadId, viewerId, orgId),
  ]);

  const byMessage = new Map<string, typeof receipts>();
  for (const r of receipts) {
    const list = byMessage.get(r.messageId) ?? [];
    list.push(r);
    byMessage.set(r.messageId, list);
  }
  for (const id of ids) {
    const delivery = deliveryFromEligibleReceiptRows(
      byMessage.get(id) ?? [],
      eligiblePeers
    );
    if (delivery) deliveryByMessage.set(id, delivery);
  }

  const extraDeliveries: Record<string, MessageDelivery | null> = {};
  for (const id of ids) {
    if (pageOwn.has(id)) continue;
    extraDeliveries[id] = deliveryByMessage.get(id) ?? null;
  }

  return { deliveryByMessage, extraDeliveries };
}

/** Refresh body/deletedAt for held ids outside the newest page (peer tombstones). */
async function hydrateHeldMessages(
  threadId: string,
  hydrateIds: string[] | undefined
): Promise<Record<string, { body: string; deletedAt: string | null }>> {
  if (!hydrateIds?.length) return {};
  const ids = [
    ...new Set(hydrateIds.filter((id) => typeof id === "string" && id.length > 0)),
  ].slice(0, MAX_RECEIPT_IDS);
  if (ids.length === 0) return {};

  const rows = await db
    .select({
      id: orgChatMessages.id,
      body: orgChatMessages.body,
      deletedAt: orgChatMessages.deletedAt,
    })
    .from(orgChatMessages)
    .where(
      and(
        eq(orgChatMessages.threadId, threadId),
        inArray(orgChatMessages.id, ids)
      )
    );

  const out: Record<string, { body: string; deletedAt: string | null }> = {};
  for (const r of rows) {
    out[r.id] = {
      body: tombstoneBody(r.deletedAt, r.body),
      deletedAt: r.deletedAt?.toISOString() ?? null,
    };
  }
  return out;
}

export async function listMessages(
  threadId: string,
  opts?: ListMessagesOpts
) {
  const before = opts?.before;
  const around = opts?.around;
  const viewerId = opts?.viewerId;
  const base = () =>
    db
      .select(messageSelect)
      .from(orgChatMessages)
      .leftJoin(profiles, eq(profiles.userId, orgChatMessages.authorUserId));

  let rows: Awaited<ReturnType<ReturnType<typeof base>["limit"]>> | undefined;
  let hasMore = false;
  let hasNewer = false;

  if (around) {
    const [anchor] = await db
      .select({
        id: orgChatMessages.id,
        threadId: orgChatMessages.threadId,
        createdAt: orgChatMessages.createdAt,
      })
      .from(orgChatMessages)
      .where(eq(orgChatMessages.id, around))
      .limit(1);

    if (anchor && anchor.threadId === threadId) {
      const half = Math.floor(MAX_MESSAGES_PAGE / 2);
      const [olderInclusive, newerStrict] = await Promise.all([
        base()
          .where(
            and(
              eq(orgChatMessages.threadId, threadId),
              or(
                lt(orgChatMessages.createdAt, anchor.createdAt),
                and(
                  eq(orgChatMessages.createdAt, anchor.createdAt),
                  lte(orgChatMessages.id, anchor.id)
                )
              )
            )
          )
          .orderBy(desc(orgChatMessages.createdAt), desc(orgChatMessages.id))
          .limit(half + 1),
        base()
          .where(
            and(
              eq(orgChatMessages.threadId, threadId),
              or(
                gt(orgChatMessages.createdAt, anchor.createdAt),
                and(
                  eq(orgChatMessages.createdAt, anchor.createdAt),
                  gt(orgChatMessages.id, anchor.id)
                )
              )
            )
          )
          .orderBy(asc(orgChatMessages.createdAt), asc(orgChatMessages.id))
          .limit(half + 1),
      ]);

      hasMore = olderInclusive.length > half;
      hasNewer = newerStrict.length > half;
      const olderPage = chronologicalPage(olderInclusive.slice(0, half));
      const newerPage = newerStrict.slice(0, half);
      rows = [...olderPage, ...newerPage];
    }
  }

  if (!rows) {
    let newestFirst;
    if (before) {
      const [anchor] = await db
        .select({
          id: orgChatMessages.id,
          threadId: orgChatMessages.threadId,
          createdAt: orgChatMessages.createdAt,
        })
        .from(orgChatMessages)
        .where(eq(orgChatMessages.id, before))
        .limit(1);

      if (anchor && anchor.threadId === threadId) {
        newestFirst = await base()
          .where(
            and(
              eq(orgChatMessages.threadId, threadId),
              or(
                lt(orgChatMessages.createdAt, anchor.createdAt),
                and(
                  eq(orgChatMessages.createdAt, anchor.createdAt),
                  lt(orgChatMessages.id, anchor.id)
                )
              )
            )
          )
          .orderBy(desc(orgChatMessages.createdAt), desc(orgChatMessages.id))
          .limit(MAX_MESSAGES_PAGE);
      }
    }

    if (!newestFirst) {
      newestFirst = await base()
        .where(eq(orgChatMessages.threadId, threadId))
        .orderBy(desc(orgChatMessages.createdAt), desc(orgChatMessages.id))
        .limit(MAX_MESSAGES_PAGE);
    }

    rows = chronologicalPage(newestFirst);
    hasMore = newestFirst.length === MAX_MESSAGES_PAGE;
  }

  const pageOwnIds = viewerId
    ? rows.filter((r) => r.authorUserId === viewerId).map((r) => r.id)
    : [];

  const pageIds = new Set(rows.map((r) => r.id));
  const hydrateOnly = (opts?.hydrateIds ?? []).filter((id) => !pageIds.has(id));

  const [{ deliveryByMessage, extraDeliveries }, hydrations] =
    await Promise.all([
      viewerId
        ? deliveriesForOwnMessages(
            threadId,
            viewerId,
            pageOwnIds,
            opts?.extraMessageIds,
            opts?.orgId
          )
        : Promise.resolve({
            deliveryByMessage: new Map<string, MessageDelivery>(),
            extraDeliveries: {} as Record<string, MessageDelivery | null>,
          }),
      hydrateHeldMessages(threadId, hydrateOnly),
    ]);

  return {
    messages: rows.map((r) => ({
      id: r.id,
      threadId: r.threadId,
      authorUserId: r.authorUserId,
      body: tombstoneBody(r.deletedAt, r.body),
      createdAt: r.createdAt.toISOString(),
      deletedAt: r.deletedAt?.toISOString() ?? null,
      displayName: r.displayName,
      avatarUrl: r.avatarUrl,
      delivery: deliveryByMessage.get(r.id) ?? null,
    })),
    hasMore,
    hasNewer,
    deliveries: extraDeliveries,
    hydrations,
  };
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export async function searchMessages(
  threadId: string,
  query: string,
  opts?: { limit?: number }
) {
  const trimmed = query.trim().slice(0, 200);
  if (!trimmed) return [];
  const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
  const pattern = `%${escapeLikePattern(trimmed)}%`;

  const rows = await db
    .select(messageSelect)
    .from(orgChatMessages)
    .leftJoin(profiles, eq(profiles.userId, orgChatMessages.authorUserId))
    .where(
      and(
        eq(orgChatMessages.threadId, threadId),
        isNull(orgChatMessages.deletedAt),
        ilike(orgChatMessages.body, pattern)
      )
    )
    .orderBy(desc(orgChatMessages.createdAt), desc(orgChatMessages.id))
    .limit(limit);

  return rows.map((r) => ({
    id: r.id,
    threadId: r.threadId,
    authorUserId: r.authorUserId,
    body: r.body,
    createdAt: r.createdAt.toISOString(),
    displayName: r.displayName,
    avatarUrl: r.avatarUrl,
  }));
}

export async function postMessage(
  threadId: string,
  authorUserId: string,
  body: string,
  opts?: { orgId?: string }
) {
  const trimmed = body.trim();
  if (!trimmed) throw new ChatError("Message cannot be empty", 400);
  if (trimmed.length > MAX_MESSAGE_BODY) {
    throw new ChatError("Message is too long", 400);
  }

  // Fetch author displayName in parallel with the write transaction.
  const authorProfilePromise = db
    .select({ displayName: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.userId, authorUserId))
    .limit(1);

  const txResult = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(orgChatMessages)
      .values({
        threadId,
        authorUserId,
        body: trimmed,
      })
      .returning();

    await tx
      .update(orgChatThreads)
      .set({
        lastMessageAt: inserted.createdAt,
        updatedAt: new Date(),
      })
      .where(eq(orgChatThreads.id, threadId));

    await tx
      .update(orgChatParticipants)
      .set({ lastReadAt: inserted.createdAt })
      .where(
        and(
          eq(orgChatParticipants.threadId, threadId),
          eq(orgChatParticipants.userId, authorUserId)
        )
      );

    let orgId = opts?.orgId;
    if (!orgId) {
      const [threadRow] = await tx
        .select({ orgId: orgChatThreads.orgId })
        .from(orgChatThreads)
        .where(eq(orgChatThreads.id, threadId))
        .limit(1);
      orgId = threadRow?.orgId;
    }

    const recipientRows = await tx
      .select({
        userId: orgChatParticipants.userId,
        participantKind: orgChatParticipants.participantKind,
        customerId: orgChatParticipants.customerId,
        hiddenAt: orgChatParticipants.hiddenAt,
      })
      .from(orgChatParticipants)
      .where(
        and(
          eq(orgChatParticipants.threadId, threadId),
          ne(orgChatParticipants.userId, authorUserId)
        )
      );

    // Skip revoked members / unlinked customers — batched (no N+1 inside tx).
    const eligibleIds = orgId
      ? await batchEligibleParticipantIds(orgId, recipientRows)
      : new Set<string>();
    const recipients = recipientRows.filter((r) => eligibleIds.has(r.userId));

    // Inbound unhides eligible recipients only when actually hidden (they keep archive).
    const hiddenRecipientIds = recipients
      .filter((r) => r.hiddenAt !== null)
      .map((r) => r.userId);
    if (hiddenRecipientIds.length > 0) {
      await tx
        .update(orgChatParticipants)
        .set({ hiddenAt: null })
        .where(
          and(
            eq(orgChatParticipants.threadId, threadId),
            inArray(orgChatParticipants.userId, hiddenRecipientIds)
          )
        );
    }

    // Semantics A: delivered on server commit (available to recipients).
    if (recipients.length > 0) {
      await tx.insert(orgChatMessageReceipts).values(
        recipients.map((r) => ({
          messageId: inserted.id,
          threadId,
          userId: r.userId,
          deliveredAt: inserted.createdAt,
          readAt: null,
        }))
      );
    }

    const deliveryStatus = aggregateMessageDelivery(
      recipients.map(() => ({
        deliveredAt: inserted.createdAt,
        readAt: null,
      }))
    );

    return {
      message: inserted,
      delivery: deliveryStatus,
      recipients,
    };
  });

  const { message, delivery, recipients: others } = txResult;
  const [authorProfile] = await authorProfilePromise;
  const who = authorProfile?.displayName?.trim() || "Someone";

  if (others.length > 0) {
    await createNotifications(
      others.map((o) => {
        const recipientKind =
          o.participantKind === "customer" ? "customer" : "member";
        return {
          recipientUserId: o.userId,
          type: "org_chat_message",
          title: `${who} sent a message`,
          body: CHAT_NOTIFICATION_BODY,
          entityType: "org_chat_thread",
          entityId: threadId,
          recipientKind,
          meta: { threadId, messageId: message.id },
        };
      })
    );
  }

  return { message, delivery };
}

export async function markThreadRead(threadId: string, userId: string) {
  const now = new Date();

  const [[participant], [thread]] = await Promise.all([
    db
      .select({
        lastReadAt: orgChatParticipants.lastReadAt,
      })
      .from(orgChatParticipants)
      .where(
        and(
          eq(orgChatParticipants.threadId, threadId),
          eq(orgChatParticipants.userId, userId)
        )
      )
      .limit(1),
    db
      .select({ lastMessageAt: orgChatThreads.lastMessageAt })
      .from(orgChatThreads)
      .where(eq(orgChatThreads.id, threadId))
      .limit(1),
  ]);

  const alreadyCaughtUp =
    !!participant?.lastReadAt &&
    !!thread?.lastMessageAt &&
    participant.lastReadAt.getTime() >= thread.lastMessageAt.getTime();

  const [stamped] = await Promise.all([
    db
      .update(orgChatMessageReceipts)
      .set({ readAt: now })
      .where(
        and(
          eq(orgChatMessageReceipts.threadId, threadId),
          eq(orgChatMessageReceipts.userId, userId),
          isNull(orgChatMessageReceipts.readAt)
        )
      )
      .returning({ messageId: orgChatMessageReceipts.messageId }),
    !alreadyCaughtUp
      ? db
          .update(orgChatParticipants)
          .set({ lastReadAt: now })
          .where(
            and(
              eq(orgChatParticipants.threadId, threadId),
              eq(orgChatParticipants.userId, userId)
            )
          )
      : Promise.resolve(),
  ]);

  // Only bump threads (inbox Realtime) when read state actually changed.
  // Re-marking an already-read open thread must not refetch forever.
  if (!alreadyCaughtUp || stamped.length > 0) {
    await touchThreadUpdatedAt(threadId);
  }
}

export async function setThreadArchived(
  threadId: string,
  userId: string,
  archived: boolean
) {
  await db
    .update(orgChatParticipants)
    .set({ archivedAt: archived ? new Date() : null })
    .where(
      and(
        eq(orgChatParticipants.threadId, threadId),
        eq(orgChatParticipants.userId, userId)
      )
    );
  await touchThreadUpdatedAt(threadId);
}

export async function hideThreadForUser(threadId: string, userId: string) {
  await db
    .update(orgChatParticipants)
    .set({ hiddenAt: new Date() })
    .where(
      and(
        eq(orgChatParticipants.threadId, threadId),
        eq(orgChatParticipants.userId, userId)
      )
    );
  await touchThreadUpdatedAt(threadId);
}

export async function unhideThreadForUser(threadId: string, userId: string) {
  const [row] = await db
    .select({
      id: orgChatParticipants.id,
      orgId: orgChatThreads.orgId,
      participantKind: orgChatParticipants.participantKind,
      customerId: orgChatParticipants.customerId,
    })
    .from(orgChatParticipants)
    .innerJoin(
      orgChatThreads,
      eq(orgChatThreads.id, orgChatParticipants.threadId)
    )
    .where(
      and(
        eq(orgChatParticipants.threadId, threadId),
        eq(orgChatParticipants.userId, userId)
      )
    )
    .limit(1);
  if (!row) return false;

  const eligible = await isEligibleParticipant({
    userId,
    orgId: row.orgId,
    participantKind: row.participantKind,
    customerId: row.customerId,
  });
  if (!eligible) return false;

  await db
    .update(orgChatParticipants)
    .set({ hiddenAt: null })
    .where(
      and(
        eq(orgChatParticipants.threadId, threadId),
        eq(orgChatParticipants.userId, userId)
      )
    );
  return true;
}

export async function deleteMessageForAuthor(
  threadId: string,
  messageId: string,
  userId: string
) {
  const [row] = await db
    .select()
    .from(orgChatMessages)
    .where(
      and(eq(orgChatMessages.id, messageId), eq(orgChatMessages.threadId, threadId))
    )
    .limit(1);
  if (!row) throw new ChatError("Not found", 404);
  if (row.authorUserId !== userId) throw new ChatError("Forbidden", 403);
  if (row.deletedAt) return row;

  const [updated] = await db
    .update(orgChatMessages)
    .set({ deletedAt: new Date(), body: "" })
    .where(eq(orgChatMessages.id, messageId))
    .returning();

  // Inbox Realtime only watches org_chat_threads — bump so peers refetch
  // and pick up DELETED_MESSAGE_LABEL when this was the latest message.
  await touchThreadUpdatedAt(threadId);

  await db
    .update(notifications)
    .set({ body: CHAT_NOTIFICATION_REDACTED })
    .where(
      and(
        eq(notifications.type, "org_chat_message"),
        eq(notifications.entityType, "org_chat_thread"),
        eq(notifications.entityId, threadId),
        sql`${notifications.meta} ->> 'messageId' = ${messageId}`
      )
    );

  return updated;
}

export async function countUnreadForUser(
  userId: string,
  opts?: { orgId?: string; portalOrgIds?: string[] }
): Promise<number> {
  const staffOrgId =
    opts?.orgId && !opts?.portalOrgIds ? opts.orgId : undefined;

  if (staffOrgId) {
    const membership = await getOrgMembership(userId, staffOrgId);
    if (!membership) return 0;
  }

  const conditions = [
    eq(orgChatParticipants.userId, userId),
    isNull(orgChatParticipants.hiddenAt),
    isNull(orgChatParticipants.archivedAt),
    isNotNull(orgChatThreads.lastMessageAt),
    or(
      isNull(orgChatParticipants.lastReadAt),
      gt(orgChatThreads.lastMessageAt, orgChatParticipants.lastReadAt)
    ),
  ];
  if (staffOrgId) conditions.push(eq(orgChatThreads.orgId, staffOrgId));
  if (opts?.portalOrgIds) {
    if (opts.portalOrgIds.length === 0) return 0;
    conditions.push(eq(orgChatThreads.kind, "customer"));
    conditions.push(inArray(orgChatThreads.orgId, opts.portalOrgIds));
  }

  const rows = await db
    .select({
      orgId: orgChatThreads.orgId,
      myKind: orgChatParticipants.participantKind,
      myCustomerId: orgChatParticipants.customerId,
    })
    .from(orgChatParticipants)
    .innerJoin(
      orgChatThreads,
      eq(orgChatThreads.id, orgChatParticipants.threadId)
    )
    .where(and(...conditions))
    .limit(MAX_THREADS);

  if (rows.length === 0) return 0;

  const needsPortalCheck = rows.some((r) => r.myKind === "customer");
  const needsMemberOrgs =
    !staffOrgId &&
    !opts?.portalOrgIds &&
    rows.some((r) => r.myKind === "member");

  if (!needsPortalCheck && !needsMemberOrgs) {
    return staffOrgId ? rows.length : 0;
  }

  const [portalCustomers, memberOrgs] = await Promise.all([
    needsPortalCheck ? listPortalCustomerOrgs(userId) : Promise.resolve([]),
    needsMemberOrgs
      ? db
          .select({ orgId: memberships.orgId })
          .from(memberships)
          .where(
            and(eq(memberships.userId, userId), eq(memberships.status, "active"))
          )
      : Promise.resolve([] as { orgId: string }[]),
  ]);
  const linkedCustomerIds = new Set(
    opts?.portalOrgIds
      ? portalCustomers
          .filter((c) => opts.portalOrgIds!.includes(c.orgId))
          .map((c) => c.customerId)
      : portalCustomers.map((c) => c.customerId)
  );
  const memberOrgSet = new Set(memberOrgs.map((r) => r.orgId));

  let count = 0;
  for (const r of rows) {
    if (r.myKind === "customer") {
      if (r.myCustomerId && linkedCustomerIds.has(r.myCustomerId)) count += 1;
    } else if (staffOrgId) {
      count += 1;
    } else if (!opts?.portalOrgIds && memberOrgSet.has(r.orgId)) {
      count += 1;
    }
  }
  return count;
}

export async function resolveOrgChatPresenceAccess(
  userId: string,
  orgId: string,
  portalRequested: boolean
): Promise<{ allowed: true; asPortal: boolean } | { allowed: false }> {
  if (portalRequested) {
    const orgs = await listPortalCustomerOrgs(userId);
    return orgs.some((o) => o.orgId === orgId)
      ? { allowed: true, asPortal: true }
      : { allowed: false };
  }
  if (await getOrgMembership(userId, orgId)) {
    return { allowed: true, asPortal: false };
  }
  // Portal client omitting portal=1 must stay strictly in portal scope (never staff visibility).
  const orgs = await listPortalCustomerOrgs(userId);
  return orgs.some((o) => o.orgId === orgId)
    ? { allowed: true, asPortal: true }
    : { allowed: false };
}

export async function assertOrgChatPresenceAccess(
  userId: string,
  orgId: string,
  portal: boolean
): Promise<boolean> {
  const access = await resolveOrgChatPresenceAccess(userId, orgId, portal);
  return access.allowed;
}

export async function touchOrgChatPresence(userId: string, orgId: string) {
  await db
    .insert(orgChatPresence)
    .values({ userId, orgId, lastSeenAt: new Date() })
    .onConflictDoUpdate({
      target: [orgChatPresence.userId, orgChatPresence.orgId],
      set: { lastSeenAt: new Date() },
    });
}

export async function listVisibleOnlineUserIds(
  viewerId: string,
  orgId: string,
  portal: boolean
): Promise<string[]> {
  const since = new Date(Date.now() - PRESENCE_TTL_MS);
  const onlinePromise = db
    .select({ userId: orgChatPresence.userId })
    .from(orgChatPresence)
    .where(
      and(
        eq(orgChatPresence.orgId, orgId),
        gt(orgChatPresence.lastSeenAt, since)
      )
    );

  if (!portal) {
    const [online, members] = await Promise.all([
      onlinePromise,
      db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(
          and(eq(memberships.orgId, orgId), eq(memberships.status, "active"))
        ),
    ]);
    return intersectIds(
      online.map((r) => r.userId),
      members.map((m) => m.userId)
    );
  }

  // Portal: fetch online users + viewer's linked customer threads in parallel
  // (avoids listInboxForUser's profile joins and DISTINCT ON message previews).
  const [online, portalCustomers, myThreadRows] = await Promise.all([
    onlinePromise,
    listPortalCustomerOrgs(viewerId),
    db
      .select({
        threadId: orgChatParticipants.threadId,
        customerId: orgChatParticipants.customerId,
      })
      .from(orgChatParticipants)
      .innerJoin(
        orgChatThreads,
        eq(orgChatThreads.id, orgChatParticipants.threadId)
      )
      .where(
        and(
          eq(orgChatParticipants.userId, viewerId),
          eq(orgChatParticipants.participantKind, "customer"),
          isNull(orgChatParticipants.hiddenAt),
          eq(orgChatThreads.orgId, orgId),
          eq(orgChatThreads.kind, "customer")
        )
      )
      .limit(MAX_THREADS),
  ]);

  const onlineIds = online.map((r) => r.userId);
  if (onlineIds.length === 0) return [];

  const linkedIds = new Set(
    portalCustomers
      .filter((c) => c.orgId === orgId)
      .map((c) => c.customerId)
  );
  const validThreadIds = myThreadRows
    .filter((r) => r.customerId && linkedIds.has(r.customerId))
    .map((r) => r.threadId);
  if (validThreadIds.length === 0) return [];

  const threadParticipants = await db
    .select({ userId: orgChatParticipants.userId })
    .from(orgChatParticipants)
    .where(inArray(orgChatParticipants.threadId, validThreadIds));

  return intersectIds(
    onlineIds,
    threadParticipants.map((p) => p.userId)
  );
}

/** Ensure all user ids are active org members. */
export async function assertActiveMembers(orgId: string, userIds: string[]) {
  if (userIds.length === 0) return;
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.status, "active"),
        inArray(memberships.userId, userIds)
      )
    );
  if (rows.length !== new Set(userIds).size) {
    throw new ChatError("One or more members are not in this organization", 400);
  }
}
