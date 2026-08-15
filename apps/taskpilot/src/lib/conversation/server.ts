import { and, asc, desc, eq, gt, inArray, isNotNull, lt, or } from "drizzle-orm";
import { db } from "@/data/store";
import {
  profiles,
  taskConversationAttachment,
  taskConversationMessages,
} from "@/db/schema";
import { canManageWorkspace } from "@/lib/auth";
import { getTaskAccessContext, assertCanWrite, type TaskAccessContext } from "@/lib/worklog/server";
import { API } from "@/lib/api-paths";
import { richTextToPlain } from "@/lib/richtext/serialize";
import {
  clampConversationLimit,
  decodeConversationCursor,
  encodeConversationCursor,
} from "./cursor";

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
  }
): Promise<ConversationListResult> {
  const limit = clampConversationLimit(query.limit);
  const before = decodeConversationCursor(query.before);
  const after = decodeConversationCursor(query.after);

  const conditions = [eq(taskConversationMessages.taskId, taskId)];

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

  const rows = await db
    .select({
      id: taskConversationMessages.id,
      taskId: taskConversationMessages.taskId,
      authorUserId: taskConversationMessages.authorUserId,
      body: taskConversationMessages.body,
      createdAt: taskConversationMessages.createdAt,
      updatedAt: taskConversationMessages.updatedAt,
      authorDisplayName: profiles.displayName,
      authorAvatarUrl: profiles.avatarUrl,
    })
    .from(taskConversationMessages)
    .leftJoin(profiles, eq(profiles.userId, taskConversationMessages.authorUserId))
    .where(and(...conditions))
    .orderBy(
      newestFirst
        ? desc(taskConversationMessages.createdAt)
        : asc(taskConversationMessages.createdAt),
      newestFirst ? desc(taskConversationMessages.id) : asc(taskConversationMessages.id)
    )
    .limit(fetchLimit);

  const extra = rows.length > limit;
  const page = extra ? rows.slice(0, limit) : rows;
  const chronological = newestFirst ? [...page].reverse() : page;

  const attMap = await attachmentsByMessageIds(
    taskId,
    chronological.map((r) => r.id)
  );
  const messages = chronological.map((r) => toMessageDto(r, attMap.get(r.id) ?? []));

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

export { getTaskAccessContext, assertCanWrite };
