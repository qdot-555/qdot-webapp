import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/data/store";
import { customers, memberships, mentions, taskAssignees, taskCollaborators, taskCustomers, tasks } from "@/db/schema";
import { canViewAllTasks, type OrgMembershipRole } from "@/lib/auth/roles";
import { uniqueMentions, type MentionEntity } from "@/lib/mentions/token";
import { parseMentionsFromHtml } from "@/lib/mentions/html";
import { createNotifications } from "@/lib/notifications/create";
import { isLikelyHtml, richTextToPlain } from "@/lib/richtext/serialize";
import { loadCustomerUserIdSet } from "@/lib/tasks/customers";

type DbExecutor = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type MentionSourceType = "task_description" | "conversation_message";

export type ResolvedMention = MentionEntity & {
  /** Auth user id to notify (member id, or customer's linked portal user). null if none. */
  recipientUserId: string | null;
};

export type MentionContext = {
  orgId: string;
  workspaceId: string | null;
  createdByUserId: string;
  /** When set, member mentions are limited to people who can view this task. */
  taskId?: string;
};

/**
 * Parse mention tokens from text and validate each one against the org /
 * workspace. Returns only mentions that resolve to a real, in-scope entity.
 * This prevents persisting or notifying foreign users/customers.
 *
 * When `taskId` is provided, member mentions are further restricted to
 * owners/admins or current assignees (so notifications never deep-link to a
 * task the recipient cannot open).
 */
export async function resolveAndValidateMentions(
  text: string | null | undefined,
  ctx: MentionContext
): Promise<ResolvedMention[]> {
  const parsed = isLikelyHtml(text) ? parseMentionsFromHtml(text) : uniqueMentions(text);
  if (parsed.length === 0) return [];

  const memberIds = parsed.filter((m) => m.type === "member").map((m) => m.id);
  const customerIds = parsed.filter((m) => m.type === "customer").map((m) => m.id);

  const validMemberIds = new Set<string>();
  if (memberIds.length > 0) {
    const rows = await db
      .select({ userId: memberships.userId, role: memberships.role })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, ctx.orgId),
          eq(memberships.status, "active"),
          inArray(memberships.userId, memberIds)
        )
      );

    let validTaskParticipantIds: Set<string> | null = null;
    if (ctx.taskId) {
      const [assigneeRows, collabRows] = await Promise.all([
        db
          .select({ userId: taskAssignees.userId })
          .from(taskAssignees)
          .where(eq(taskAssignees.taskId, ctx.taskId)),
        db
          .select({ userId: taskCollaborators.userId })
          .from(taskCollaborators)
          .where(eq(taskCollaborators.taskId, ctx.taskId)),
      ]);
      validTaskParticipantIds = new Set([
        ...assigneeRows.map((r) => r.userId),
        ...collabRows.map((r) => r.userId),
      ]);
    }

    for (const r of rows) {
      if (!validTaskParticipantIds) {
        validMemberIds.add(r.userId);
        continue;
      }
      const role = r.role as OrgMembershipRole;
      if (
        canViewAllTasks(role) ||
        validTaskParticipantIds.has(r.userId)
      ) {
        validMemberIds.add(r.userId);
      }
    }
  }

  const validCustomers = new Map<string, string | null>();
  if (customerIds.length > 0) {
    let allowedCustomerIds: string[] | null = null;
    if (ctx.taskId) {
      const taskCustRows = await db
        .select({ customerId: taskCustomers.customerId })
        .from(taskCustomers)
        .where(eq(taskCustomers.taskId, ctx.taskId));
      allowedCustomerIds = taskCustRows.map((r) => r.customerId);
    }

    const filteredCustomerIds = allowedCustomerIds !== null
      ? customerIds.filter((id) => allowedCustomerIds!.includes(id))
      : customerIds;

    if (filteredCustomerIds.length > 0) {
      const conditions = [
        eq(customers.orgId, ctx.orgId),
        eq(customers.isActive, true),
        isNull(customers.removedAt),
        inArray(customers.id, filteredCustomerIds),
      ];
      if (ctx.workspaceId) conditions.push(eq(customers.workspaceId, ctx.workspaceId));
      const rows = await db
        .select({ id: customers.id, userId: customers.userId })
        .from(customers)
        .where(and(...conditions));
      for (const r of rows) validCustomers.set(r.id, r.userId ?? null);
    }
  }

  const resolved: ResolvedMention[] = [];
  for (const m of parsed) {
    if (m.type === "member" && validMemberIds.has(m.id)) {
      resolved.push({ ...m, recipientUserId: m.id });
    } else if (m.type === "customer" && validCustomers.has(m.id)) {
      resolved.push({ ...m, recipientUserId: validCustomers.get(m.id) ?? null });
    }
  }
  return resolved;
}

/**
 * Replace the mention rows for a given source (description or comment) with the
 * supplied resolved mentions. Returns the set of newly-added mention keys
 * (compared to what existed before) so callers can notify only new mentions.
 */
export async function syncMentions(
  tx: DbExecutor,
  source: {
    sourceType: MentionSourceType;
    sourceId: string;
    taskId: string;
    orgId: string;
    createdByUserId: string;
  },
  resolved: ResolvedMention[]
): Promise<Set<string>> {
  const existing = await tx
    .select({
      mentionedType: mentions.mentionedType,
      mentionedUserId: mentions.mentionedUserId,
      mentionedCustomerId: mentions.mentionedCustomerId,
    })
    .from(mentions)
    .where(
      and(
        eq(mentions.sourceType, source.sourceType),
        eq(mentions.sourceId, source.sourceId)
      )
    );

  const existingKeys = new Set(
    existing.map((e) =>
      e.mentionedType === "member"
        ? `member:${e.mentionedUserId}`
        : `customer:${e.mentionedCustomerId}`
    )
  );

  await tx
    .delete(mentions)
    .where(
      and(
        eq(mentions.sourceType, source.sourceType),
        eq(mentions.sourceId, source.sourceId)
      )
    );

  if (resolved.length > 0) {
    await tx.insert(mentions).values(
      resolved.map((m) => ({
        orgId: source.orgId,
        taskId: source.taskId,
        sourceType: source.sourceType,
        sourceId: source.sourceId,
        mentionedType: m.type,
        mentionedUserId: m.type === "member" ? m.id : null,
        mentionedCustomerId: m.type === "customer" ? m.id : null,
        createdByUserId: source.createdByUserId,
      }))
    );
  }

  const newKeys = new Set<string>();
  for (const m of resolved) {
    const key = `${m.type}:${m.id}`;
    if (!existingKeys.has(key)) newKeys.add(key);
  }
  return newKeys;
}

/**
 * Create in-app notifications for newly-added mentions. Skips the author
 * (self-mention) and any mention without a notifiable auth user (e.g. a
 * customer who has not accepted a portal invite — handled in Phase 2 via email).
 */
export async function notifyNewMentions(params: {
  resolved: ResolvedMention[];
  newKeys: Set<string>;
  sourceType: MentionSourceType;
  taskId: string;
  boardId: string;
  messageId?: string | null;
  actorUserId: string;
  /** Recipients to skip (e.g. assignee who already gets a conversation notice). */
  excludeUserIds?: Iterable<string>;
}): Promise<void> {
  const { resolved, newKeys, sourceType, taskId, boardId, messageId, actorUserId } = params;
  const excluded = new Set(params.excludeUserIds ?? []);

  const [taskMeta] = await db
    .select({ title: tasks.title })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);
  const taskTitle = taskMeta?.title ?? "Task";

  const type =
    sourceType === "conversation_message" ? "mention_conversation_message" : "mention_description";
  const tab = sourceType === "conversation_message" ? "conversation" : "overview";

  const recipients = new Set<string>();
  for (const m of resolved) {
    if (!newKeys.has(`${m.type}:${m.id}`)) continue;
    if (!m.recipientUserId) continue;
    if (m.recipientUserId === actorUserId) continue;
    if (excluded.has(m.recipientUserId)) continue;
    recipients.add(m.recipientUserId);
  }

  if (recipients.size === 0) return;

  const customerUserIds = await loadCustomerUserIdSet(db, [...recipients]);
  await createNotifications(
    [...recipients].map((recipientUserId) => ({
      recipientUserId,
      type,
      title:
        sourceType === "conversation_message"
          ? `You were mentioned in a conversation on ${taskTitle}`
          : `You were mentioned on ${taskTitle}`,
      body: null,
      recipientKind: customerUserIds.has(recipientUserId) ? "customer" : "member",
      meta: {
        boardId,
        taskId,
        tab,
        ...(messageId ? { messageId } : {}),
      },
      entityType: "task",
      entityId: taskId,
    }))
  );
}

/** Convenience preview used by callers that want plain-text excerpts. */
export function mentionPreview(text: string, max = 120): string {
  const plain = richTextToPlain(text);
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}

/** Remove all mention rows for a deleted source (e.g. comment deletion). */
export async function clearMentionsForSource(
  tx: DbExecutor,
  sourceType: MentionSourceType,
  sourceId: string
): Promise<void> {
  await tx
    .delete(mentions)
    .where(and(eq(mentions.sourceType, sourceType), eq(mentions.sourceId, sourceId)));
}
