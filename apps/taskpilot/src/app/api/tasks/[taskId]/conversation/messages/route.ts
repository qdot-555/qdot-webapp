import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import {
  taskConversationAttachment,
  taskConversationMessages,
  tasks,
} from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { createNotifications } from "@/lib/notifications/create";
import { insertConversationHistory } from "@/lib/conversation/history";
import {
  assertCanConverse,
  findIdempotentMessage,
  getMessageById,
  getTaskAccessContext,
  listConversationMessages,
} from "@/lib/conversation/server";
import { getDelegationWorkspaceSegmentForTask } from "@/lib/delegation-task-access";
import { indexAttachmentsAfterCommit } from "@/lib/files/index-writer";
import {
  mentionPreview,
  notifyNewMentions,
  resolveAndValidateMentions,
  syncMentions,
} from "@/lib/mentions/server";
import { prepareRichText } from "@/lib/richtext/sanitize";
import { RICHTEXT_MAX_HTML, RICHTEXT_MAX_PLAIN } from "@/lib/richtext/feature";
import { loadAssigneeUserIdsForTask } from "@/lib/tasks/assignees";
import { canUserViewTask } from "@/lib/tasks/visibility";
import {
  resolveAttachmentForCommit,
  type ClientAttachmentInput,
  type ResolvedAttachmentRow,
} from "@/lib/storage/commit";
import type { StorageScope } from "@/lib/storage/types";
import {
  isConversationMessageVisible,
  resolveConversationBoundaryContext,
} from "@/lib/conversation/boundaries";

const ParamsSchema = z.object({
  taskId: z.string().uuid(),
});

const AttachmentInput = z.object({
  stagingToken: z.string().optional().nullable(),
  storagePath: z.string().optional().nullable(),
  fileName: z.string().min(1),
  sizeBytes: z.number().int().nonnegative(),
  contentType: z.string().nullable().optional(),
});

const CreateBody = z
  .object({
    body: z.string().max(RICHTEXT_MAX_HTML).optional().default(""),
    targetAudience: z
      .enum(["all", "upstream", "downstream", "internal", "customer", "direct"])
      .optional()
      .default("all"),
    targetUserId: z.string().uuid().optional().nullable(),
    attachments: z.array(AttachmentInput).max(20).optional().default([]),
  })
  .strict();

type RouteContext = { params: Promise<{ taskId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = ParamsSchema.parse(await context.params);
    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }

    const viewerContext = await resolveConversationBoundaryContext(db, {
      taskId,
      callerUserId: user.id,
      orgId: access.task.orgId ?? null,
      workspaceRole: access.workspace?.role ?? null,
    });

    const { searchParams } = req.nextUrl;
    const limitRaw = searchParams.get("limit");
    const result = await listConversationMessages(taskId, {
      limit: limitRaw ? Number(limitRaw) : undefined,
      before: searchParams.get("before"),
      after: searchParams.get("after"),
      updatedSince: searchParams.get("updatedSince"),
      viewerContext,
    });

    return NextResponse.json({
      ok: true,
      ...result,
      audienceOptions: viewerContext?.audienceOptions ?? [],
    });
  } catch (error) {
    return NextResponse.json({ ok: false, error: String(error) }, { status: 400 });
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId } = ParamsSchema.parse(await context.params);
    const parsed = CreateBody.parse(await req.json());
    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }
    if (!assertCanConverse(access.workspace)) {
      return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
    }

    const viewerContext = await resolveConversationBoundaryContext(db, {
      taskId,
      callerUserId: user.id,
      orgId: access.task.orgId ?? null,
      workspaceRole: access.workspace?.role ?? null,
    });

    if (parsed.targetAudience === "direct" && !parsed.targetUserId) {
      return NextResponse.json(
        { ok: false, error: "targetUserId is required when targetAudience is direct" },
        { status: 400 }
      );
    }

    if (parsed.targetUserId) {
      if (viewerContext && !viewerContext.allowedAuthorUserIds.has(parsed.targetUserId)) {
        return NextResponse.json(
          { ok: false, error: "targetUserId is not an allowed recipient in this conversation" },
          { status: 400 }
        );
      }
    }

    const idempotencyKey = req.headers.get("Idempotency-Key")?.trim() || null;
    if (idempotencyKey) {
      const existing = await findIdempotentMessage(taskId, user.id, idempotencyKey);
      if (existing) {
        return NextResponse.json({ ok: true, message: existing, idempotent: true });
      }
    }

    const hasAttachments = parsed.attachments.length > 0;
    const prepared = prepareRichText(parsed.body, {
      maxPlain: RICHTEXT_MAX_PLAIN.conversation,
      required: !hasAttachments,
    });
    if (!prepared.ok) {
      return NextResponse.json({ ok: false, error: prepared.error }, { status: 400 });
    }
    const body = prepared.html;

    const ctx = await getDelegationWorkspaceSegmentForTask(taskId);
    if (!ctx) {
      return NextResponse.json({ ok: false, error: "Task not found" }, { status: 404 });
    }

    const storageScope: StorageScope = {
      orgId: access.task.orgId ?? null,
      workspaceId: access.task.workspaceId ?? ctx.workspaceSegment,
      boardId: ctx.boardId,
      taskId,
      kind: "conversation",
      uploaderUserId: user.id,
    };

    const resolvedAttachments: ResolvedAttachmentRow[] = [];
    for (const att of parsed.attachments as ClientAttachmentInput[]) {
      const resolved = await resolveAttachmentForCommit({
        att,
        taskId,
        userId: user.id,
        kind: "conversation",
        workspaceSegment: ctx.workspaceSegment,
        scope: storageScope,
      });
      if (!resolved.ok) {
        return NextResponse.json({ ok: false, error: resolved.error }, { status: 400 });
      }
      resolvedAttachments.push(resolved.row);
    }

    const [taskMeta] = await db
      .select({ title: tasks.title })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);

    const assigneeIds = await loadAssigneeUserIdsForTask(db, taskId);
    const orgId = access.task.orgId;
    const resolvedMentions = orgId
      ? await resolveAndValidateMentions(body, {
          orgId,
          workspaceId: access.task.workspaceId ?? null,
          createdByUserId: user.id,
          taskId,
        })
      : [];

    const { insertedId, newMentionKeys, attachmentIds } = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(taskConversationMessages)
        .values({
          taskId,
          authorUserId: user.id,
          body,
          targetAudience: parsed.targetAudience ?? "all",
          targetUserId: parsed.targetUserId ?? null,
          idempotencyKey,
        })
        .returning({ id: taskConversationMessages.id });

      await insertConversationHistory(tx, {
        taskId,
        messageId: inserted.id,
        editedByUserId: user.id,
        action: "created",
        previousBody: null,
        nextBody: body,
      });

      const ids: string[] = [];
      for (const row of resolvedAttachments) {
        const [att] = await tx
          .insert(taskConversationAttachment)
          .values({
            messageId: inserted.id,
            storagePath: row.storagePath,
            storageProvider: row.storageProvider,
            storageConnectionId: row.storageConnectionId,
            externalFileId: row.externalFileId,
            externalUrl: row.externalUrl,
            checksum: row.checksum,
            fileName: row.fileName,
            contentType: row.contentType,
            sizeBytes: row.sizeBytes,
            uploadedByUserId: user.id,
          })
          .returning({ id: taskConversationAttachment.id });
        ids.push(att.id);
      }

      const newKeys =
        orgId && resolvedMentions.length > 0
          ? await syncMentions(
              tx,
              {
                sourceType: "conversation_message",
                sourceId: inserted.id,
                taskId,
                orgId,
                createdByUserId: user.id,
              },
              resolvedMentions
            )
          : new Set<string>();

      return { insertedId: inserted.id, newMentionKeys: newKeys, attachmentIds: ids };
    });

    if (attachmentIds.length > 0) {
      try {
        await indexAttachmentsAfterCommit({
          taskId,
          kind: "conversation",
          attachmentIds,
        });
      } catch (explorerErr) {
        console.error("[file-explorer] index conversation attachments failed", explorerErr);
      }
    }

    const created = await getMessageById(taskId, insertedId);

    const isRecipientAllowed = (recipientId: string) => {
      if (!viewerContext) return true;
      return isConversationMessageVisible({
        viewerUserId: recipientId,
        viewerIsCustomer: viewerContext.customerUserIds.includes(recipientId),
        viewerIsCollaborator: !viewerContext.regularOrgMemberIds.has(recipientId),
        viewerIsSubCollaborator: Boolean(
          viewerContext.inviterMap.get(recipientId) &&
            !viewerContext.regularOrgMemberIds.has(viewerContext.inviterMap.get(recipientId)!)
        ),
        viewerDelegatorUserId: viewerContext.inviterMap.get(recipientId) ?? null,
        regularOrgMemberIds: viewerContext.regularOrgMemberIds,
        customerUserIds: viewerContext.customerUserIds,
        inviterMap: viewerContext.inviterMap,
        message: {
          authorUserId: user.id,
          targetAudience: parsed.targetAudience ?? "all",
          targetUserId: parsed.targetUserId ?? null,
        },
      });
    };

    // Only people who can still open the task: an assignment row left under a revoked
    // delegation is not a reason to send them the task's conversation.
    const assigneeIdsToNotify: string[] = [];
    for (const id of assigneeIds) {
      if (id === user.id || !isRecipientAllowed(id)) continue;
      if (await canUserViewTask(db, { taskId, userId: id })) assigneeIdsToNotify.push(id);
    }
    if (assigneeIdsToNotify.length > 0) {
      const title = taskMeta?.title ?? "Task";
      const preview = mentionPreview(body);
      await createNotifications(
        assigneeIdsToNotify.map((assigneeId) => ({
          recipientUserId: assigneeId,
          type: "task_conversation_message",
          title: `New message on ${title}`,
          body: preview,
          recipientKind: "member" as const,
          meta: {
            boardId: access.task.boardId,
            taskId,
            messageId: insertedId,
            tab: "conversation",
          },
          entityType: "task",
          entityId: taskId,
        }))
      );
    }

    if (newMentionKeys.size > 0) {
      await notifyNewMentions({
        resolved: resolvedMentions.filter(
          (m) => !m.recipientUserId || isRecipientAllowed(m.recipientUserId)
        ),
        newKeys: newMentionKeys,
        sourceType: "conversation_message",
        taskId,
        boardId: access.task.boardId,
        messageId: insertedId,
        actorUserId: user.id,
        excludeUserIds: assigneeIds,
      });
    }

    return NextResponse.json({ ok: true, message: created });
  } catch (error) {
    return NextResponse.json({ ok: false, error: String(error) }, { status: 400 });
  }
}
