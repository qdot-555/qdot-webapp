import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { comments } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { insertCommentHistory } from "@/lib/comment-history";
import {
  assertCanDeleteComment,
  assertCanWrite,
  assertCommentAuthor,
  getTaskAccessContext,
  listTaskComments,
} from "@/lib/comments/server";
import {
  clearMentionsForSource,
  notifyNewMentions,
  resolveAndValidateMentions,
  syncMentions,
} from "@/lib/mentions/server";
import { prepareRichText } from "@/lib/richtext/sanitize";
import { RICHTEXT_MAX_HTML, RICHTEXT_MAX_PLAIN } from "@/lib/richtext/feature";

const ParamsSchema = z.object({
  taskId: z.string().uuid(),
  commentId: z.string().uuid(),
});

const PatchBody = z
  .object({
    body: z.string().min(1).max(RICHTEXT_MAX_HTML),
  })
  .strict();

type RouteContext = { params: Promise<{ taskId: string; commentId: string }> };

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId, commentId } = ParamsSchema.parse(await context.params);
    const parsed = PatchBody.parse(await req.json());
    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }
    if (!assertCanWrite(access.workspace)) {
      return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
    }

    const author = await assertCommentAuthor(commentId, user.id);
    if (!author || author.taskId !== taskId) {
      return NextResponse.json({ ok: false, error: "Comment not found" }, { status: 404 });
    }

    const prepared = prepareRichText(parsed.body, {
      maxPlain: RICHTEXT_MAX_PLAIN.comment,
      required: true,
    });
    if (!prepared.ok) {
      return NextResponse.json({ ok: false, error: prepared.error }, { status: 400 });
    }
    const body = prepared.html;

    const orgId = access.task.orgId;
    const resolvedMentions = orgId
      ? await resolveAndValidateMentions(body, {
          orgId,
          workspaceId: access.task.workspaceId ?? null,
          createdByUserId: user.id,
          taskId,
        })
      : [];

    const newMentionKeys = await db.transaction(async (tx) => {
      await insertCommentHistory(tx, {
        taskId,
        commentId,
        editedByUserId: user.id,
        action: "edited",
        previousBody: author.body,
        nextBody: body,
      });

      await tx
        .update(comments)
        .set({ body, updatedAt: new Date() })
        .where(eq(comments.id, commentId));

      if (orgId) {
        return syncMentions(
          tx,
          {
            sourceType: "comment",
            sourceId: commentId,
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
        sourceType: "comment",
        taskId,
        boardId: access.task.boardId,
        commentId,
        actorUserId: user.id,
      });
    }

    const commentList = await listTaskComments(taskId);
    return NextResponse.json({ ok: true, comments: commentList });
  } catch (error) {
    return NextResponse.json({ ok: false, error: String(error) }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, context: RouteContext) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const { taskId, commentId } = ParamsSchema.parse(await context.params);
    const access = await getTaskAccessContext(taskId, user.id);
    if (!access) {
      return NextResponse.json({ ok: false, error: "Task not found or access denied" }, { status: 404 });
    }
    if (!assertCanWrite(access.workspace)) {
      return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
    }

    const deletable = await assertCanDeleteComment(commentId, user.id, access);
    if (!deletable || deletable.taskId !== taskId) {
      return NextResponse.json({ ok: false, error: "Comment not found" }, { status: 404 });
    }

    await db.transaction(async (tx) => {
      await insertCommentHistory(tx, {
        taskId,
        commentId,
        editedByUserId: user.id,
        action: "deleted",
        previousBody: deletable.body,
        nextBody: null,
      });

      await clearMentionsForSource(tx, "comment", commentId);
      await tx.delete(comments).where(eq(comments.id, commentId));
    });

    const commentList = await listTaskComments(taskId);
    return NextResponse.json({ ok: true, comments: commentList });
  } catch (error) {
    return NextResponse.json({ ok: false, error: String(error) }, { status: 400 });
  }
}
