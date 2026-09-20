import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/data/store";
import {
  customers,
  memberships,
  notifications,
  orgChatMessages,
  orgChatParticipants,
  orgChatThreads,
  profiles,
} from "@/db/schema";

import type { ChatKind, InboxThread, ParticipantKind } from "./types";
import {
  MAX_MESSAGE_BODY,
  MAX_MESSAGES_PAGE,
  MAX_THREADS,
  canCreateThreads,
  chatNotificationHref,
  dmPairKey,
  isUnreadThread,
} from "./rules";

export type { ChatKind, InboxThread, ParticipantKind };
export {
  MAX_MESSAGE_BODY,
  MAX_MESSAGES_PAGE,
  MAX_THREADS,
  canCreateThreads,
  dmPairKey,
};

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

export async function isParticipant(
  threadId: string,
  userId: string
): Promise<boolean> {
  const [row] = await db
    .select({ id: orgChatParticipants.id })
    .from(orgChatParticipants)
    .where(
      and(
        eq(orgChatParticipants.threadId, threadId),
        eq(orgChatParticipants.userId, userId)
      )
    )
    .limit(1);
  return !!row;
}

export async function getThreadForUser(threadId: string, userId: string) {
  const [thread] = await db
    .select()
    .from(orgChatThreads)
    .where(eq(orgChatThreads.id, threadId))
    .limit(1);
  if (!thread) return null;
  if (!(await isParticipant(threadId, userId))) return null;
  return thread;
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
  opts?: { orgId?: string; kind?: ChatKind }
): Promise<InboxThread[]> {
  const myParts = await db
    .select({
      threadId: orgChatParticipants.threadId,
      lastReadAt: orgChatParticipants.lastReadAt,
    })
    .from(orgChatParticipants)
    .where(eq(orgChatParticipants.userId, userId));

  if (myParts.length === 0) return [];

  const threadIds = myParts.map((p) => p.threadId);
  const readMap = new Map(myParts.map((p) => [p.threadId, p.lastReadAt]));

  const conditions = [inArray(orgChatThreads.id, threadIds)];
  if (opts?.orgId) conditions.push(eq(orgChatThreads.orgId, opts.orgId));
  if (opts?.kind) conditions.push(eq(orgChatThreads.kind, opts.kind));

  const threads = await db
    .select()
    .from(orgChatThreads)
    .where(and(...conditions))
    .orderBy(desc(orgChatThreads.lastMessageAt), desc(orgChatThreads.updatedAt))
    .limit(MAX_THREADS);

  const parts = await loadParticipants(threads.map((t) => t.id));
  const partsByThread = new Map<string, typeof parts>();
  for (const p of parts) {
    const list = partsByThread.get(p.threadId) ?? [];
    list.push(p);
    partsByThread.set(p.threadId, list);
  }

  // Last message preview per thread (simple fetch of recent messages)
  const previews = new Map<string, string>();
  if (threads.length > 0) {
    const recent = await db
      .select({
        threadId: orgChatMessages.threadId,
        body: orgChatMessages.body,
        createdAt: orgChatMessages.createdAt,
      })
      .from(orgChatMessages)
      .where(inArray(orgChatMessages.threadId, threads.map((t) => t.id)))
      .orderBy(desc(orgChatMessages.createdAt))
      .limit(threads.length * 3);

    for (const row of recent) {
      if (!previews.has(row.threadId)) {
        previews.set(row.threadId, row.body);
      }
    }
  }

  return threads.map((t) => {
    const lastRead = readMap.get(t.id);
    const unread = isUnreadThread(t.lastMessageAt, lastRead);
    const plist = partsByThread.get(t.id) ?? [];
    return {
      id: t.id,
      orgId: t.orgId,
      kind: t.kind as ChatKind,
      title: t.title,
      lastMessageAt: t.lastMessageAt?.toISOString() ?? null,
      updatedAt: t.updatedAt.toISOString(),
      unread,
      preview: previews.get(t.id) ?? null,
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
  if (existing) return existing;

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
    if (again) return again;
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

  return db.transaction(async (tx) => {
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

    if (existing) {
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
      return existing;
    }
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
}

export async function listMessages(threadId: string, before?: string) {
  let rows;
  if (before) {
    const [anchor] = await db
      .select()
      .from(orgChatMessages)
      .where(eq(orgChatMessages.id, before))
      .limit(1);
    if (anchor) {
      rows = await db
        .select({
          id: orgChatMessages.id,
          threadId: orgChatMessages.threadId,
          authorUserId: orgChatMessages.authorUserId,
          body: orgChatMessages.body,
          createdAt: orgChatMessages.createdAt,
          displayName: profiles.displayName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(orgChatMessages)
        .leftJoin(profiles, eq(profiles.userId, orgChatMessages.authorUserId))
        .where(
          and(
            eq(orgChatMessages.threadId, threadId),
            sql`${orgChatMessages.createdAt} < ${anchor.createdAt}`
          )
        )
        .orderBy(asc(orgChatMessages.createdAt), asc(orgChatMessages.id))
        .limit(MAX_MESSAGES_PAGE);
    }
  }

  if (!rows) {
    rows = await db
      .select({
        id: orgChatMessages.id,
        threadId: orgChatMessages.threadId,
        authorUserId: orgChatMessages.authorUserId,
        body: orgChatMessages.body,
        createdAt: orgChatMessages.createdAt,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(orgChatMessages)
      .leftJoin(profiles, eq(profiles.userId, orgChatMessages.authorUserId))
      .where(eq(orgChatMessages.threadId, threadId))
      .orderBy(asc(orgChatMessages.createdAt), asc(orgChatMessages.id))
      .limit(MAX_MESSAGES_PAGE);
  }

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
  body: string
) {
  const trimmed = body.trim();
  if (!trimmed) throw new ChatError("Message cannot be empty", 400);
  if (trimmed.length > MAX_MESSAGE_BODY) {
    throw new ChatError("Message is too long", 400);
  }

  const [message] = await db
    .insert(orgChatMessages)
    .values({
      threadId,
      authorUserId,
      body: trimmed,
    })
    .returning();

  await db
    .update(orgChatThreads)
    .set({
      lastMessageAt: message.createdAt,
      updatedAt: new Date(),
    })
    .where(eq(orgChatThreads.id, threadId));

  // Author has read up to now
  await db
    .update(orgChatParticipants)
    .set({ lastReadAt: message.createdAt })
    .where(
      and(
        eq(orgChatParticipants.threadId, threadId),
        eq(orgChatParticipants.userId, authorUserId)
      )
    );

  // Notify other participants (portal customers deep-link to /portal)
  const others = await db
    .select({
      userId: orgChatParticipants.userId,
      participantKind: orgChatParticipants.participantKind,
    })
    .from(orgChatParticipants)
    .where(
      and(
        eq(orgChatParticipants.threadId, threadId),
        ne(orgChatParticipants.userId, authorUserId)
      )
    );

  const [authorProfile] = await db
    .select({ displayName: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.userId, authorUserId))
    .limit(1);

  const who = authorProfile?.displayName?.trim() || "Someone";
  const preview =
    trimmed.length > 80 ? `${trimmed.slice(0, 77)}…` : trimmed;

  if (others.length > 0) {
    await db.insert(notifications).values(
      others.map((o) => {
        const href = chatNotificationHref(
          o.participantKind === "customer" ? "customer" : "member",
          threadId
        );
        return {
          recipientUserId: o.userId,
          type: "org_chat_message",
          title: `${who} sent a message`,
          body: preview,
          entityType: "org_chat_thread",
          entityId: threadId,
          meta: { threadId, href },
        };
      })
    );
  }

  return message;
}

export async function markThreadRead(threadId: string, userId: string) {
  await db
    .update(orgChatParticipants)
    .set({ lastReadAt: new Date() })
    .where(
      and(
        eq(orgChatParticipants.threadId, threadId),
        eq(orgChatParticipants.userId, userId)
      )
    );
}

export async function countUnreadForUser(userId: string): Promise<number> {
  const inbox = await listInboxForUser(userId);
  return inbox.filter((t) => t.unread).length;
}

export class ChatError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ChatError";
    this.status = status;
  }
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
