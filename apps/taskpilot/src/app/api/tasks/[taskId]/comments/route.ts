import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { comments, notifications, tasks } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { insertCommentHistory } from "@/lib/comment-history";
import {
  assertCanWrite,
  getTaskAccessContext,
  listTaskComments,
} from "@/lib/comments/server";
import {
  mentionPreview,
  notifyNewMentions,
  resolveAndValidateMentions,
  syncMentions,
} from "@/lib/mentions/server";
import { prepareRichText } from "@/lib/richtext/sanitize";
import { RICHTEXT_MAX_HTML, RICHTEXT_MAX_PLAIN } from "@/lib/richtext/feature";
import { loadAssigneeUserIdsForTask } from "@/lib/tasks/assignees";

const ParamsSchema = z.object({
  taskId: z.string().uuid(),
});

const CreateBody = z
  .object({
    body: z.string().min(1).max(RICHTEXT_MAX_HTML),
  })
  .strict();

type RouteContext = { params: Promise<{ taskId: string }> };

export async function GET(_req: NextRequest, context: RouteContext) {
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

    const commentList = await listTaskComments(taskId);
    return NextResponse.json({ ok: true, comments: commentList });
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
    if (!assertCanWrite(access.workspace)) {
      return NextResponse.json({ ok: false, error: "Insufficient permissions" }, { status: 403 });
    }

    const prepared = prepareRichText(parsed.body, {
      maxPlain: RICHTEXT_MAX_PLAIN.comment,
      required: true,
    });
    if (!prepared.ok) {
      return NextResponse.json({ ok: false, error: prepared.error }, { status: 400 });
    }
    const body = prepared.html;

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

    const { insertedId, newMentionKeys } = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(comments)
        .values({
          taskId,
          authorUserId: user.id,
          body,
        })
        .returning({ id: comments.id });

      await insertCommentHistory(tx, {
        taskId,
        commentId: inserted.id,
        editedByUserId: user.id,
        action: "created",
        previousBody: null,
        nextBody: body,
      });

      const newKeys =
        orgId && resolvedMentions.length > 0
          ? await syncMentions(
              tx,
              {
                sourceType: "comment",
                sourceId: inserted.id,
                taskId,
                orgId,
                createdByUserId: user.id,
              },
              resolvedMentions
            )
          : new Set<string>();

      return { insertedId: inserted.id, newMentionKeys: newKeys };
    });

    const commentList = await listTaskComments(taskId);
    const created = commentList.find((c) => c.id === insertedId);

    const assigneeIdsToNotify = assigneeIds.filter((id) => id !== user.id);
    if (assigneeIdsToNotify.length > 0) {
      const title = taskMeta?.title ?? "Task";
      const preview = mentionPreview(body);
      for (const assigneeId of assigneeIdsToNotify) {
        try {
          await db.insert(notifications).values({
            recipientUserId: assigneeId,
            type: "task_comment",
            title: `New comment on ${title}`,
            body: preview,
            meta: {
              boardId: access.task.boardId,
              taskId,
              commentId: insertedId,
              tab: "comments",
            },
            entityType: "task",
            entityId: taskId,
          });
        } catch (err) {
          console.error("[Comments] Failed to create notification:", err);
        }
      }
    }

    if (newMentionKeys.size > 0) {
      await notifyNewMentions({
        resolved: resolvedMentions,
        newKeys: newMentionKeys,
        sourceType: "comment",
        taskId,
        boardId: access.task.boardId,
        commentId: insertedId,
        actorUserId: user.id,
        excludeUserIds: assigneeIds,
      });
    }

    return NextResponse.json({ ok: true, comment: created ?? null, comments: commentList });
  } catch (error) {
    return NextResponse.json({ ok: false, error: String(error) }, { status: 400 });
  }
}
