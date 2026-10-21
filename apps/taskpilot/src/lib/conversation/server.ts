import { and, asc, desc, eq, gt, inArray, isNotNull, lt, or } from "drizzle-orm";
import { db } from "@/data/store";
import {
  profiles,
  taskConversationAttachment,
  taskConversationMessages,
} from "@/db/schema";
import { canManageWorkspace, canWriteInWorkspace, type WorkspaceContext } from "@/lib/auth";
import { isCollaboratorRole } from "@/lib/auth/roles";
import { getTaskAccessContext, assertCanWrite, type TaskAccessContext } from "@/lib/worklog/server";
import { API } from "@/lib/api-paths";
import { richTextToPlain } from "@/lib/richtext/serialize";
import {
  clampConversationLimit,
  decodeConversationCursor,
  encodeConversationCursor,
} from "./cursor";

import type { ConversationAudienceContext } from "./audience";
import { buildMentionMasker } from "./neighbors";

export type ConversationAttachmentDto = {
  id: string;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
  downloadUrl: string;
  storageProvider?: string;
  externalUrl?: string | null;
};

export type ConversationMessageDto = {
  id: string;
  taskId: string;
  author: {
    id: string;
    displayName: string | null;
    avatarUrl: string | null;
  };
  body: string;
  bodyPlain: string;
  createdAt: string;
  updatedAt: string | null;
  edited: boolean;
  targetAudience?: string | null;
  targetUserId?: string | null;
  attachments: ConversationAttachmentDto[];
};

export type ConversationListResult = {
  messages: ConversationMessageDto[];
  hasMoreBefore: boolean;
  hasMoreAfter: boolean;
  nextBefore: string | null;
  nextAfter: string | null;
};

function attachmentDto(
  taskId: string,
  row: {
    id: string;
    fileName: string;
    contentType: string | null;
    sizeBytes: number;
    storageProvider: string;
    externalUrl: string | null;
  }
): ConversationAttachmentDto {
  return {
    id: row.id,
    fileName: row.fileName,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    downloadUrl: API.TASK_CONVERSATION_ATTACHMENT(taskId, row.id),
    storageProvider: row.storageProvider,
    externalUrl: row.externalUrl,
  };
}

function toMessageDto(
  row: {
    id: string;
    taskId: string;
    authorUserId: string;
    body: string;
    targetAudience?: string | null;
    targetUserId?: string | null;
    createdAt: Date;
    updatedAt: Date | null;
    authorDisplayName: string | null;
    authorAvatarUrl: string | null;
  },
  attachments: ConversationAttachmentDto[]
): ConversationMessageDto {
  return {
    id: row.id,
    taskId: row.taskId,
    author: {
      id: row.authorUserId,
      displayName: row.authorDisplayName,
      avatarUrl: row.authorAvatarUrl,
    },
    body: row.body,
    bodyPlain: richTextToPlain(row.body),
    targetAudience: row.targetAudience ?? "all",
    targetUserId: row.targetUserId ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt?.toISOString() ?? null,
    edited: Boolean(row.updatedAt),
    attachments,
  };
}

async function attachmentsByMessageIds(
  taskId: string,
  messageIds: string[]
): Promise<Map<string, ConversationAttachmentDto[]>> {
  const map = new Map<string, ConversationAttachmentDto[]>();
  if (messageIds.length === 0) return map;
  const rows = await db
    .select({
      id: taskConversationAttachment.id,
      messageId: taskConversationAttachment.messageId,
      fileName: taskConversationAttachment.fileName,
      contentType: taskConversationAttachment.contentType,
      sizeBytes: taskConversationAttachment.sizeBytes,
      storageProvider: taskConversationAttachment.storageProvider,
      externalUrl: taskConversationAttachment.externalUrl,
    })
    .from(taskConversationAttachment)
    .where(inArray(taskConversationAttachment.messageId, messageIds));
  for (const r of rows) {
    const list = map.get(r.messageId) ?? [];
    list.push(attachmentDto(taskId, r));
    map.set(r.messageId, list);
  }
  return map;
}

export async function getMessageById(
  taskId: string,
  messageId: string
): Promise<ConversationMessageDto | null> {
  const [row] = await db
    .select({
      id: taskConversationMessages.id,
      taskId: taskConversationMessages.taskId,
      authorUserId: taskConversationMessages.authorUserId,
      body: taskConversationMessages.body,
      targetAudience: taskConversationMessages.targetAudience,
      targetUserId: taskConversationMessages.targetUserId,
      createdAt: taskConversationMessages.createdAt,
      updatedAt: taskConversationMessages.updatedAt,
      authorDisplayName: profiles.displayName,
      authorAvatarUrl: profiles.avatarUrl,
    })
    .from(taskConversationMessages)
    .leftJoin(profiles, eq(profiles.userId, taskConversationMessages.authorUserId))
    .where(
      and(eq(taskConversationMessages.id, messageId), eq(taskConversationMessages.taskId, taskId))
    )
    .limit(1);
  if (!row) return null;
  const atts = await attachmentsByMessageIds(taskId, [row.id]);
  return toMessageDto(row, atts.get(row.id) ?? []);
}

export async function listConversationMessages(
  taskId: string,
  query: {
    limit?: number;
    before?: string | null;
    after?: string | null;
    updatedSince?: string | null;
    allowedAuthorUserIds?: Set<string> | string[] | null;
    /** The viewer's audience policy: only messages it allows are returned (and counted for paging). */
    audience?: ConversationAudienceContext | null;
  }
): Promise<ConversationListResult> {
  const limit = clampConversationLimit(query.limit);
  const before = decodeConversationCursor(query.before);
  const after = decodeConversationCursor(query.after);

  const conditions = [eq(taskConversationMessages.taskId, taskId)];

  if (query.audience === null) {
    return { messages: [], hasMoreBefore: false, hasMoreAfter: false, nextBefore: null, nextAfter: null };
  }
  if (query.audience) {
    // filtered below, page by page
  } else if (query.allowedAuthorUserIds !== undefined && query.allowedAuthorUserIds !== null) {
    const authorIds = Array.from(query.allowedAuthorUserIds);
    if (authorIds.length === 0) {
      return {
        messages: [],
        hasMoreBefore: false,
        hasMoreAfter: false,
        nextBefore: null,
        nextAfter: null,
      };
    }
    conditions.push(inArray(taskConversationMessages.authorUserId, authorIds));
  }

  if (query.updatedSince) {
    const since = new Date(query.updatedSince);
    if (!Number.isNaN(since.getTime())) {
      conditions.push(
        or(
          gt(taskConversationMessages.createdAt, since),
          and(isNotNull(taskConversationMessages.updatedAt), gt(taskConversationMessages.updatedAt, since))
        )!
      );
    }
  }

  if (before) {
    const beforeDate = new Date(before.createdAt);
    conditions.push(
      or(
        lt(taskConversationMessages.createdAt, beforeDate),
        and(eq(taskConversationMessages.createdAt, beforeDate), lt(taskConversationMessages.id, before.id))
      )!
    );
  }

  if (after) {
    const afterDate = new Date(after.createdAt);
    conditions.push(
      or(
        gt(taskConversationMessages.createdAt, afterDate),
        and(eq(taskConversationMessages.createdAt, afterDate), gt(taskConversationMessages.id, after.id))
      )!
    );
  }

  const fetchLimit = limit + 1;
  const newestFirst = !after && (Boolean(before) || (!before && !query.updatedSince));

  const select = {
    id: taskConversationMessages.id,
    taskId: taskConversationMessages.taskId,
    authorUserId: taskConversationMessages.authorUserId,
    body: taskConversationMessages.body,
    targetAudience: taskConversationMessages.targetAudience,
    targetUserId: taskConversationMessages.targetUserId,
    createdAt: taskConversationMessages.createdAt,
    updatedAt: taskConversationMessages.updatedAt,
    authorDisplayName: profiles.displayName,
    authorAvatarUrl: profiles.avatarUrl,
  };
  const order = [
    newestFirst ? desc(taskConversationMessages.createdAt) : asc(taskConversationMessages.createdAt),
    newestFirst ? desc(taskConversationMessages.id) : asc(taskConversationMessages.id),
  ];

  type Row = Awaited<ReturnType<typeof fetchBatch>>[number];
  function fetchBatch(extra: ReturnType<typeof and> | undefined, size: number) {
    return db
      .select(select)
      .from(taskConversationMessages)
      .leftJoin(profiles, eq(profiles.userId, taskConversationMessages.authorUserId))
      .where(and(...conditions, extra))
      .orderBy(...order)
      .limit(size);
  }

  let rows: Row[];
  if (!query.audience) {
    rows = await fetchBatch(undefined, fetchLimit);
  } else {
    // Visibility depends on each message's author seat at the time, so filter in order,
    // batch by batch, until a full page (plus one, for hasMore) is found.
    const visible = query.audience.isVisible;
    rows = [];
    const batchSize = Math.max(fetchLimit * 2, 100);
    let cursor: { createdAt: Date; id: string } | null = null;
    for (;;) {
      const keyset: ReturnType<typeof and> | undefined = cursor
        ? newestFirst
          ? or(
              lt(taskConversationMessages.createdAt, cursor.createdAt),
              and(eq(taskConversationMessages.createdAt, cursor.createdAt), lt(taskConversationMessages.id, cursor.id))
            )
          : or(
              gt(taskConversationMessages.createdAt, cursor.createdAt),
              and(eq(taskConversationMessages.createdAt, cursor.createdAt), gt(taskConversationMessages.id, cursor.id))
            )
        : undefined;
      const batch = await fetchBatch(keyset, batchSize);
      for (const r of batch) {
        if (visible(r)) rows.push(r);
        if (rows.length >= fetchLimit) break;
      }
      if (rows.length >= fetchLimit || batch.length < batchSize) break;
      const last = batch[batch.length - 1];
      cursor = { createdAt: last.createdAt, id: last.id };
    }
  }

  const extra = rows.length > limit;
  const page = extra ? rows.slice(0, limit) : rows;
  const chronological = newestFirst ? [...page].reverse() : page;

  const attMap = await attachmentsByMessageIds(
    taskId,
    chronological.map((r) => r.id)
  );
  // Mentioned people the reader may not know (other branches, further up or down the chain,
  // customers for collaborators) are shown as a neutral chip.
  const mask = query.audience
    ? await buildMentionMasker(db, taskId, query.audience.viewer, chronological.map((r) => r.body))
    : (b: string) => b;
  const messages = chronological.map((r) => toMessageDto({ ...r, body: mask(r.body) }, attMap.get(r.id) ?? []));

  const first = messages[0];
  const last = messages[messages.length - 1];

  let hasMoreBefore = false;
  let hasMoreAfter = false;
  if (before) {
    hasMoreBefore = extra;
    hasMoreAfter = true;
  } else if (after) {
    hasMoreAfter = extra;
    hasMoreBefore = true;
  } else if (query.updatedSince) {
    hasMoreAfter = extra;
    hasMoreBefore = false;
  } else {
    hasMoreBefore = extra;
    hasMoreAfter = false;
  }

  return {
    messages,
    hasMoreBefore,
    hasMoreAfter,
    nextBefore: first ? encodeConversationCursor(first.createdAt, first.id) : null,
    nextAfter: last ? encodeConversationCursor(last.createdAt, last.id) : null,
  };
}

export async function findIdempotentMessage(
  taskId: string,
  authorUserId: string,
  idempotencyKey: string
): Promise<ConversationMessageDto | null> {
  const [row] = await db
    .select({ id: taskConversationMessages.id })
    .from(taskConversationMessages)
    .where(
      and(
        eq(taskConversationMessages.taskId, taskId),
        eq(taskConversationMessages.authorUserId, authorUserId),
        eq(taskConversationMessages.idempotencyKey, idempotencyKey)
      )
    )
    .limit(1);
  if (!row) return null;
  return getMessageById(taskId, row.id);
}

export async function assertMessageAuthor(
  messageId: string,
  userId: string
): Promise<{ id: string; taskId: string; authorUserId: string; body: string } | null> {
  const [row] = await db
    .select({
      id: taskConversationMessages.id,
      taskId: taskConversationMessages.taskId,
      authorUserId: taskConversationMessages.authorUserId,
      body: taskConversationMessages.body,
    })
    .from(taskConversationMessages)
    .where(eq(taskConversationMessages.id, messageId))
    .limit(1);
  if (!row || row.authorUserId !== userId) return null;
  return row;
}

export async function assertCanDeleteMessage(
  messageId: string,
  userId: string,
  access: TaskAccessContext
): Promise<{ id: string; taskId: string; authorUserId: string; body: string } | null> {
  const [row] = await db
    .select({
      id: taskConversationMessages.id,
      taskId: taskConversationMessages.taskId,
      authorUserId: taskConversationMessages.authorUserId,
      body: taskConversationMessages.body,
    })
    .from(taskConversationMessages)
    .where(eq(taskConversationMessages.id, messageId))
    .limit(1);
  if (!row || row.taskId !== access.task.id) return null;
  if (row.authorUserId === userId) return row;
  if (access.workspace && canManageWorkspace(access.workspace.role)) return row;
  return null;
}

export function assertCanConverse(workspace: WorkspaceContext | null): boolean {
  if (!workspace) return true;
  return canWriteInWorkspace(workspace.role) || isCollaboratorRole(workspace.role);
}

export { getTaskAccessContext, assertCanWrite };
