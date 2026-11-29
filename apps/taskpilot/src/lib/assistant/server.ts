import { and, count, desc, eq, lt, sql } from "drizzle-orm";
import { db } from "@/data/store";
import { assistantConversations, assistantMessages } from "@/db/schema";
import {
  CANCELLED_MESSAGE,
  MAX_CONVERSATIONS_LIST,
  MAX_CONVERSATIONS_PER_WORKSPACE,
  MAX_MESSAGES_PAGE,
  NO_WORKSPACE,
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
 * A user's chats in one workspace, most recently used first — since a chat's
 * plans can only be confirmed in the workspace it was started in. The limit is
 * as many as a workspace may keep, so this is all of them.
 */
export async function listConversations(userId: string, workspaceId: string): Promise<AssistantConversationRow[]> {
  const rows = await db
    .select()
    .from(assistantConversations)
    .where(and(eq(assistantConversations.userId, userId), eq(assistantConversations.workspaceId, workspaceId)))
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
  if (total >= MAX_CONVERSATIONS_PER_WORKSPACE) {
    throw new ConversationCapError();
  }
  const [row] = await db
    .insert(assistantConversations)
    .values({ userId, workspaceId })
    .returning();
  return row;
}

/**
 * Why a chat may not be written to or have its plans claimed now: it belongs to
 * a workspace other than the active one, or none is active. Null when it may.
 */
export function workspaceMismatch(
  chatWorkspaceId: string,
  activeWorkspaceId: string | undefined
): { ok: false; error: "workspace_mismatch"; code?: typeof NO_WORKSPACE; message: string } | null {
  if (activeWorkspaceId === chatWorkspaceId) return null;
  return {
    ok: false,
    error: "workspace_mismatch",
    ...(activeWorkspaceId ? {} : { code: NO_WORKSPACE }),
    message: activeWorkspaceId
      ? "This chat belongs to a different workspace than the one now open. Switch back, or ask again here."
      : "No workspace is open. Choose one, then ask again.",
  };
}

export class ConversationCapError extends Error {
  constructor() {
    super(`Conversation limit of ${MAX_CONVERSATIONS_PER_WORKSPACE} reached`);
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

/** What a claimed plan whose result never arrived says, since it may have run. */
export const UNKNOWN_OUTCOME =
  "This may or may not have been done — the result never came back. Check before asking again.";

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
            // A claim with no result recorded may have run and lost only its
            // report (a closed tab, a dropped connection), so it is not called
            // a failure: asking again could make a second invoice or invite.
            result: {
              ok: false,
              message: UNKNOWN_OUTCOME,
            },
            plan: undefined,
          },
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(assistantMessages.id, row.id),
            // Still the stale claim: a result recorded meanwhile is kept.
            eq(assistantMessages.status, "running"),
            lt(assistantMessages.updatedAt, new Date(now - RUNNING_RECLAIM_MS))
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
    // Reclaim orphan — said as unknown, not failed, for the reason above.
    // Only if it is still the same stale claim: the tab that holds it may
    // record its real result between the read above and this write, and that
    // result must not be replaced with "unknown".
    const [reclaimed] = await db
      .update(assistantMessages)
      .set({
        status: "failed",
        payload: {
          ...(typeof row.payload === "object" && row.payload ? row.payload : {}),
          plan: undefined,
          result: { ok: false, message: UNKNOWN_OUTCOME },
        },
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(assistantMessages.id, messageId),
          eq(assistantMessages.status, "running"),
          lt(assistantMessages.updatedAt, new Date(Date.now() - RUNNING_RECLAIM_MS))
        )
      )
      .returning();
    const now = reclaimed ?? (await readMessage(messageId));
    return { ok: false, reason: "not_pending", message: now ? mapMessage(now) : undefined };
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
    // Claimed or cancelled elsewhere between the read and the write.
    const now = await readMessage(messageId);
    return { ok: false, reason: "not_pending", message: now ? mapMessage(now) : undefined };
  }

  return { ok: true, message: mapMessage(claimed) };
}

async function readMessage(messageId: string) {
  const [row] = await db.select().from(assistantMessages).where(eq(assistantMessages.id, messageId)).limit(1);
  return row ?? null;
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

/**
 * Cancels a plan still waiting on Confirm. When it is no longer waiting,
 * `current` says what it became instead — cancelled already, confirmed, or
 * failed or expired — so the screen can say that rather than guess; null when
 * there is no such plan in this chat.
 */
export async function cancelPlan(
  messageId: string,
  conversationId: string
): Promise<
  | { cancelled: AssistantMessageRow }
  | { current: { status: MessageStatus; result: AssistantPayload["result"] | null } | null }
> {
  const [row] = await db
    .select()
    .from(assistantMessages)
    .where(and(eq(assistantMessages.id, messageId), eq(assistantMessages.conversationId, conversationId)))
    .limit(1);
  const now = row ? mapMessage(row) : null;
  if (!now || now.status !== "pending_plan") {
    return { current: now && { status: now.status, result: now.payload?.result ?? null } };
  }

  const [updated] = await db
    .update(assistantMessages)
    .set({
      status: "cancelled",
      payload: {
        ...(now.payload ?? {}),
        plan: undefined,
        result: { ok: true, message: CANCELLED_MESSAGE },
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
  if (updated) return { cancelled: mapMessage(updated) };

  // Confirmed or cancelled between the read and the write: what it is now.
  const after = await readMessage(messageId);
  const settled = after ? mapMessage(after) : null;
  return { current: settled && { status: settled.status, result: settled.payload?.result ?? null } };
}
