import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { taskConversationMessages } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { insertConversationHistory } from "@/lib/conversation/history";
import {
  assertCanDeleteMessage,
  assertCanConverse,
  assertMessageAuthor,
  getTaskAccessContext,
  listConversationMessages,
} from "@/lib/conversation/server";
import { clearMentionsForSource, notifyNewMentions, syncMentions, type ResolvedMention } from "@/lib/mentions/server";
import {
  loadMentionCandidates,
  resolveConversationAudience,
  resolveMentionsAgainstCandidates,
} from "@/lib/conversation/audience";
import { prepareRichText } from "@/lib/richtext/sanitize";
import { RICHTEXT_MAX_HTML, RICHTEXT_MAX_PLAIN } from "@/lib/richtext/feature";
import { deleteExplorerEntriesForAttachment } from "@/lib/files/index-writer";
import { taskConversationAttachment } from "@/db/schema";
import { isReadOnlyCollaborationRecord } from "@/lib/tasks/collaboration-record-guard";

const ParamsSchema = z.object({
  taskId: z.string().uuid(),
  messageId: z.string().uuid(),
});

const PatchBody = z
  .object({
    body: z.string().min(1).max(RICHTEXT_MAX_HTML),
  })
  .strict();

type RouteContext = { params: Promise<{ taskId: string; messageId: string }> };

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId, messageId } = ParamsSchema.parse(await context.params);
    const parsed = PatchBody.parse(await req.json());
    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }
    if (!assertCanConverse(access.workspace)) {
      return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
    }
    if (await isReadOnlyCollaborationRecord(db, taskId, user.id)) {
      return NextResponse.json({ ok: false, error: "This collaboration has been stopped: it is a read-only record" }, { status: 409 });
    }

    const audience = access.task.orgId ? await resolveConversationAudience(db, taskId, user.id) : undefined;
    if (audience === null) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }

    const author = await assertMessageAuthor(messageId, user.id);
    if (!author || author.taskId !== taskId) {
      return NextResponse.json({ ok: false, error: "Message not found" }, { status: 404 });
    }

    const prepared = prepareRichText(parsed.body, {
      maxPlain: RICHTEXT_MAX_PLAIN.conversation,
      required: true,
    });
    if (!prepared.ok) {
      return NextResponse.json({ ok: false, error: prepared.error }, { status: 400 });
    }
    const body = prepared.html;

    const orgId = access.task.orgId;
    // Mentions are checked against the message's own audience, from the author's seat now.
    let resolvedMentions: ResolvedMention[] = [];
    if (orgId && audience) {
      const [stored] = await db
        .select({ targetAudience: taskConversationMessages.targetAudience, targetUserId: taskConversationMessages.targetUserId })
        .from(taskConversationMessages)
        .where(eq(taskConversationMessages.id, messageId))
        .limit(1);
      const candidates = await loadMentionCandidates(db, taskId, audience.viewer, {
        kind: "conversation",
        audience: stored?.targetUserId ? "direct" : stored?.targetAudience,
      });
      const checked = resolveMentionsAgainstCandidates(body, candidates);
      if (!checked.ok) {
        return NextResponse.json({ ok: false, error: checked.error }, { status: 400 });
      }
      resolvedMentions = checked.resolved;
    }

    const newMentionKeys = await db.transaction(async (tx) => {
      await insertConversationHistory(tx, {
        taskId,
        messageId,
        editedByUserId: user.id,
        action: "edited",
        previousBody: author.body,
        nextBody: body,
      });

      await tx
        .update(taskConversationMessages)
        .set({ body, updatedAt: new Date() })
        .where(eq(taskConversationMessages.id, messageId));

      if (orgId) {
        return syncMentions(
          tx,
          {
            sourceType: "conversation_message",
            sourceId: messageId,
            taskId,
            orgId,
            createdByUserId: user.id,
          },
          resolvedMentions
        );
      }
      return new Set<string>();
    });

    if (newMentionKeys.size > 0) {
      await notifyNewMentions({
        resolved: resolvedMentions,
        newKeys: newMentionKeys,
        sourceType: "conversation_message",
        taskId,
        boardId: access.task.boardId,
        messageId,
        actorUserId: user.id,
      });
    }

    const listed = await listConversationMessages(taskId, { audience });
    return NextResponse.json({ ok: true, messages: listed.messages });
  } catch (error) {
    return handleApiError(error, "An unexpected error occurred", 400);
  }
}

export async function DELETE(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId, messageId } = ParamsSchema.parse(await context.params);
    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }
    if (!assertCanConverse(access.workspace)) {
      return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
    }
    if (await isReadOnlyCollaborationRecord(db, taskId, user.id)) {
      return NextResponse.json({ ok: false, error: "This collaboration has been stopped: it is a read-only record" }, { status: 409 });
    }

    const audience = access.task.orgId ? await resolveConversationAudience(db, taskId, user.id) : undefined;
    if (audience === null) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }

    const deletable = await assertCanDeleteMessage(messageId, user.id, access);
    if (!deletable || deletable.taskId !== taskId) {
      return NextResponse.json({ ok: false, error: "Message not found" }, { status: 404 });
    }
    // A manager may delete only messages they can read; a hidden one stays "not found".
    if (audience) {
      const [row] = await db
        .select({
          authorUserId: taskConversationMessages.authorUserId,
          targetAudience: taskConversationMessages.targetAudience,
          targetUserId: taskConversationMessages.targetUserId,
          createdAt: taskConversationMessages.createdAt,
        })
        .from(taskConversationMessages)
        .where(eq(taskConversationMessages.id, messageId))
        .limit(1);
      if (!row || !audience.isVisible(row)) {
        return NextResponse.json({ ok: false, error: "Message not found" }, { status: 404 });
      }
    }

    const atts = await db
      .select({ id: taskConversationAttachment.id })
      .from(taskConversationAttachment)
      .where(eq(taskConversationAttachment.messageId, messageId));

    await db.transaction(async (tx) => {
      await insertConversationHistory(tx, {
        taskId,
        messageId,
        editedByUserId: user.id,
        action: "deleted",
        previousBody: deletable.body,
        nextBody: null,
      });

      await clearMentionsForSource(tx, "conversation_message", messageId);
      await tx.delete(taskConversationMessages).where(eq(taskConversationMessages.id, messageId));
    });

    for (const att of atts) {
      try {
        await deleteExplorerEntriesForAttachment({
          attachmentKind: "conversation",
          attachmentId: att.id,
        });
      } catch (explorerErr) {
        console.error("[file-explorer] delete conversation attachment index failed", explorerErr);
      }
    }

    const listed = await listConversationMessages(taskId, { audience });
    return NextResponse.json({ ok: true, messages: listed.messages });
  } catch (error) {
    return handleApiError(error, "An unexpected error occurred", 400);
  }
}
import { handleApiError } from "@/lib/api-error";
