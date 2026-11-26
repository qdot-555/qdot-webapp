import { and, count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { assistantConversations, assistantMessages } from "@/db/schema";
import {
  MAX_CONVERSATIONS_LIST,
  MAX_CONVERSATIONS_PER_USER,
  MAX_MESSAGES_PAGE,
  PLAN_TTL_MS,
  RUNNING_RECLAIM_MS,
  parseAssistantPayload,
  payloadWithinSize,
  type AssistantPayload,
} from "./payload";

export type MessageStatus =
  | "pending_plan"
  | "running"
  | "completed"
  | "cancelled"
  | "final"
  | "failed";

export interface AssistantConversationRow {
  id: string;
  userId: string;
  workspaceId: string;
  title: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AssistantMessageRow {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  body: string;
  payload: AssistantPayload | null;
  status: MessageStatus;
  planExpiresAt: Date | null;
  clientExchangeId: string;
  createdAt: Date;
  updatedAt: Date;
}

function mapMessage(row: typeof assistantMessages.$inferSelect): AssistantMessageRow {
  const payload = row.payload != null ? parseAssistantPayload(row.payload) : null;
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role as "user" | "assistant",
    body: row.body,
    payload,
    status: row.status as MessageStatus,
    planExpiresAt: row.planExpiresAt,
    clientExchangeId: row.clientExchangeId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * A user's chats, most recently used first, a page at a time. `workspaceId`
 * keeps the list to one workspace, since a chat's plans can only be confirmed
 * in the workspace it was started in; `before` is the last chat of the page
 * already shown.
 */
export async function listConversations(
  userId: string,
  opts?: { workspaceId?: string; before?: string }
): Promise<AssistantConversationRow[]> {
  const conditions = [eq(assistantConversations.userId, userId)];
  if (opts?.workspaceId) conditions.push(eq(assistantConversations.workspaceId, opts.workspaceId));
  if (opts?.before) {
    // Compared inside the database: a JavaScript Date keeps milliseconds and
    // the column keeps microseconds, so a round trip would misplace the anchor.
    // A cursor for a chat since deleted is ignored, and the first page read
    // again (the caller drops what it already has), rather than matching nothing.
    conditions.push(
      sql`(not exists (select 1 from assistant_conversations c where c.id = ${opts.before} and c.user_id = ${userId})
        or (${assistantConversations.updatedAt}, ${assistantConversations.id}) < (select c.updated_at, c.id from assistant_conversations c where c.id = ${opts.before} and c.user_id = ${userId}))`
    );
  }
  const rows = await db
    .select()
    .from(assistantConversations)
    .where(and(...conditions))
    .orderBy(desc(assistantConversations.updatedAt), desc(assistantConversations.id))
    .limit(MAX_CONVERSATIONS_LIST);
  return rows;
}

/**
 * A person's chats in one workspace — the same set History lists, so when the
 * limit is reached every chat that counts toward it can be seen and deleted.
 */
export async function countConversations(userId: string, workspaceId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(assistantConversations)
    .where(and(eq(assistantConversations.userId, userId), eq(assistantConversations.workspaceId, workspaceId)));
  return Number(row?.n ?? 0);
}

export async function createConversation(
  userId: string,
  workspaceId: string
): Promise<AssistantConversationRow> {
  const total = await countConversations(userId, workspaceId);
  if (total >= MAX_CONVERSATIONS_PER_USER) {
    throw new ConversationCapError();
  }
  const [row] = await db
    .insert(assistantConversations)
    .values({ userId, workspaceId })
    .returning();
  return row;
}

export class ConversationCapError extends Error {
  constructor() {
    super(`Conversation limit of ${MAX_CONVERSATIONS_PER_USER} reached`);
    this.name = "ConversationCapError";
  }
}

export async function getOwnedConversation(
  conversationId: string,
  userId: string
): Promise<AssistantConversationRow | null> {
  const [row] = await db
    .select()
    .from(assistantConversations)
    .where(
      and(
        eq(assistantConversations.id, conversationId),
        eq(assistantConversations.userId, userId)
      )
    )
    .limit(1);
  return row ?? null;
}

export async function deleteConversation(
  conversationId: string,
  userId: string
): Promise<boolean> {
  const deleted = await db
    .delete(assistantConversations)
    .where(
      and(
        eq(assistantConversations.id, conversationId),
        eq(assistantConversations.userId, userId)
      )
    )
    .returning({ id: assistantConversations.id });
  return deleted.length > 0;
}

export async function listMessages(
  conversationId: string,
  opts?: { before?: string; limit?: number }
): Promise<AssistantMessageRow[]> {
  const limit = Math.min(opts?.limit ?? MAX_MESSAGES_PAGE, MAX_MESSAGES_PAGE);
  const conditions = [eq(assistantMessages.conversationId, conversationId)];

  if (opts?.before) {
    // After the anchor in the order below, not just older than it: a question
    // and its answer are written in one transaction and share a timestamp, so
    // "older" alone drops whichever of the pair a page ended before. Compared
    // inside the database, because a JavaScript Date drops the column's
    // microseconds and would misplace the anchor.
    // A cursor that is not a message of this chat is ignored, and the newest
    // page read, rather than matching nothing.
    conditions.push(
      sql`(not exists (select 1 from assistant_messages m where m.id = ${opts.before} and m.conversation_id = ${conversationId})
        or (${assistantMessages.createdAt}, ${assistantMessages.id}) < (select m.created_at, m.id from assistant_messages m where m.id = ${opts.before} and m.conversation_id = ${conversationId}))`
    );
  }

  // The newest page, read newest first and turned back round below: oldest first
  // with a limit would reopen a long chat at its beginning and leave out the
  // questions asked last. `before` pages further back from there.
  const rows = await db
    .select()
    .from(assistantMessages)
    .where(and(...conditions))
    .orderBy(desc(assistantMessages.createdAt), desc(assistantMessages.id))
    .limit(limit);

  // Reclaim orphaned running claims before returning
  const now = Date.now();
  for (const row of rows) {
    if (
      row.status === "running" &&
      row.updatedAt &&
      now - row.updatedAt.getTime() > RUNNING_RECLAIM_MS
    ) {
      await db
        .update(assistantMessages)
        .set({
          status: "failed",
          payload: {
            ...(typeof row.payload === "object" && row.payload ? row.payload : {}),
            result: {
              ok: false,
              message: "This action timed out. Ask again if you still want it done.",
            },
            plan: undefined,
          },
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(assistantMessages.id, row.id),
            eq(assistantMessages.status, "running")
          )
        );
    }
  }

  const refreshed = await db
    .select()
    .from(assistantMessages)
    .where(and(...conditions))
    .orderBy(desc(assistantMessages.createdAt), desc(assistantMessages.id))
    .limit(limit);

  return refreshed.reverse().map(mapMessage);
}

export interface AppendExchangeInput {
  conversationId: string;
  clientExchangeId: string;
  userBody: string;
  assistantBody: string;
  payload?: AssistantPayload | null;
  status?: MessageStatus;
  planExpiresAt?: Date | null;
  titleIfEmpty?: string | null;
}

export async function appendExchange(input: AppendExchangeInput): Promise<{
  userMessage: AssistantMessageRow;
  assistantMessage: AssistantMessageRow;
}> {
  if (input.payload && !payloadWithinSize(input.payload)) {
    throw new Error("Payload too large");
  }

  const status = input.status ?? "final";
  const planExpiresAt =
    status === "pending_plan"
      ? input.planExpiresAt ?? new Date(Date.now() + PLAN_TTL_MS)
      : input.planExpiresAt ?? null;

  // Idempotent: return existing pair if already written
  const existing = await db
    .select()
    .from(assistantMessages)
    .where(
      and(
        eq(assistantMessages.conversationId, input.conversationId),
        eq(assistantMessages.clientExchangeId, input.clientExchangeId)
      )
    );

  if (existing.length >= 2) {
    const user = existing.find((m) => m.role === "user");
    const assistant = existing.find((m) => m.role === "assistant");
    if (user && assistant) {
      return { userMessage: mapMessage(user), assistantMessage: mapMessage(assistant) };
    }
  }

  const result = await db.transaction(async (tx) => {
    let userRow = existing.find((m) => m.role === "user");
    let assistantRow = existing.find((m) => m.role === "assistant");

    if (!userRow) {
      try {
        const [inserted] = await tx
          .insert(assistantMessages)
          .values({
            conversationId: input.conversationId,
            role: "user",
            body: input.userBody,
            clientExchangeId: input.clientExchangeId,
            status: "final",
          })
          .returning();
        userRow = inserted;
      } catch {
        const [again] = await tx
          .select()
          .from(assistantMessages)
          .where(
            and(
              eq(assistantMessages.conversationId, input.conversationId),
              eq(assistantMessages.clientExchangeId, input.clientExchangeId),
              eq(assistantMessages.role, "user")
            )
          )
          .limit(1);
        userRow = again;
      }
    }

    if (!assistantRow) {
      try {
        const [inserted] = await tx
          .insert(assistantMessages)
          .values({
            conversationId: input.conversationId,
            role: "assistant",
            body: input.assistantBody,
            payload: input.payload ?? null,
            clientExchangeId: input.clientExchangeId,
            status,
            planExpiresAt,
          })
          .returning();
        assistantRow = inserted;
      } catch {
        const [again] = await tx
          .select()
          .from(assistantMessages)
          .where(
            and(
              eq(assistantMessages.conversationId, input.conversationId),
              eq(assistantMessages.clientExchangeId, input.clientExchangeId),
              eq(assistantMessages.role, "assistant")
            )
          )
          .limit(1);
        assistantRow = again;
      }
    }

    await tx
      .update(assistantConversations)
      .set({
        updatedAt: new Date(),
        ...(input.titleIfEmpty
          ? {
              title: sql`COALESCE(${assistantConversations.title}, ${input.titleIfEmpty})`,
            }
          : {}),
      })
      .where(eq(assistantConversations.id, input.conversationId));

    return { userRow: userRow!, assistantRow: assistantRow! };
  });

  return {
    userMessage: mapMessage(result.userRow),
    assistantMessage: mapMessage(result.assistantRow),
  };
}

/**
 * Atomic claim: pending_plan → running. Returns the row if claimed, null if not.
 * Also rejects expired plans (marks failed).
 */
export async function claimPendingPlan(
  messageId: string,
  conversationId: string
): Promise<
  | { ok: true; message: AssistantMessageRow }
  | { ok: false; reason: "not_found" | "expired" | "not_pending" | "workspace"; message?: AssistantMessageRow }
> {
  const [row] = await db
    .select()
    .from(assistantMessages)
    .where(
      and(
        eq(assistantMessages.id, messageId),
        eq(assistantMessages.conversationId, conversationId),
        eq(assistantMessages.role, "assistant")
      )
    )
    .limit(1);

  if (!row) return { ok: false, reason: "not_found" };

  if (row.status === "running") {
    // Still within reclaim window — treat as already claimed
    if (
      row.updatedAt &&
      Date.now() - row.updatedAt.getTime() <= RUNNING_RECLAIM_MS
    ) {
      return { ok: false, reason: "not_pending", message: mapMessage(row) };
    }
    // Reclaim orphan
    await db
      .update(assistantMessages)
      .set({ status: "failed", updatedAt: new Date() })
      .where(eq(assistantMessages.id, messageId));
    return { ok: false, reason: "not_pending" };
  }

  if (row.status !== "pending_plan") {
    return { ok: false, reason: "not_pending", message: mapMessage(row) };
  }

  if (row.planExpiresAt && row.planExpiresAt.getTime() < Date.now()) {
    const [expired] = await db
      .update(assistantMessages)
      .set({
        status: "failed",
        payload: {
          ...(typeof row.payload === "object" && row.payload ? row.payload : {}),
          plan: undefined,
          result: {
            ok: false,
            message: "This plan expired. Ask again if you still want it done.",
          },
        },
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(assistantMessages.id, messageId),
          eq(assistantMessages.status, "pending_plan")
        )
      )
      .returning();
    return {
      ok: false,
      reason: "expired",
      message: expired ? mapMessage(expired) : undefined,
    };
  }

  const [claimed] = await db
    .update(assistantMessages)
    .set({ status: "running", updatedAt: new Date() })
    .where(
      and(
        eq(assistantMessages.id, messageId),
        eq(assistantMessages.status, "pending_plan")
      )
    )
    .returning();

  if (!claimed) {
    return { ok: false, reason: "not_pending" };
  }

  return { ok: true, message: mapMessage(claimed) };
}

export async function completePlan(
  messageId: string,
  conversationId: string,
  result: { ok: boolean; message: string; href?: string; linkLabel?: string }
): Promise<AssistantMessageRow | null> {
  const [row] = await db
    .select()
    .from(assistantMessages)
    .where(
      and(
        eq(assistantMessages.id, messageId),
        eq(assistantMessages.conversationId, conversationId)
      )
    )
    .limit(1);
  if (!row) return null;

  const prev =
    typeof row.payload === "object" && row.payload
      ? (row.payload as Record<string, unknown>)
      : {};

  const [updated] = await db
    .update(assistantMessages)
    .set({
      status: "completed",
      payload: { ...prev, plan: undefined, result },
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(assistantMessages.id, messageId),
        eq(assistantMessages.status, "running")
      )
    )
    .returning();

  return updated ? mapMessage(updated) : null;
}

export async function cancelPlan(
  messageId: string,
  conversationId: string
): Promise<AssistantMessageRow | null> {
  const [row] = await db
    .select()
    .from(assistantMessages)
    .where(
      and(
        eq(assistantMessages.id, messageId),
        eq(assistantMessages.conversationId, conversationId),
        eq(assistantMessages.status, "pending_plan")
      )
    )
    .limit(1);
  if (!row) return null;

  const prev =
    typeof row.payload === "object" && row.payload
      ? (row.payload as Record<string, unknown>)
      : {};

  const [updated] = await db
    .update(assistantMessages)
    .set({
      status: "cancelled",
      payload: {
        ...prev,
        plan: undefined,
        result: { ok: true, message: "Left alone — nothing was created." },
      },
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(assistantMessages.id, messageId),
        eq(assistantMessages.status, "pending_plan")
      )
    )
    .returning();

  return updated ? mapMessage(updated) : null;
}

export async function getLatestConversation(
  userId: string
): Promise<AssistantConversationRow | null> {
  const [row] = await db
    .select()
    .from(assistantConversations)
    .where(eq(assistantConversations.userId, userId))
    .orderBy(desc(assistantConversations.updatedAt))
    .limit(1);
  return row ?? null;
}

/** Truncate first question for conversation title. */
export function titleFromQuestion(question: string): string {
  const t = question.trim().replace(/\s+/g, " ");
  return t.length <= 80 ? t : `${t.slice(0, 77)}…`;
}
