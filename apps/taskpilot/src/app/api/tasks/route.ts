import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/data/store";
import { tasks, boards, customers, profiles, notifications } from "@/db/schema";
import { and, asc, count, eq } from "drizzle-orm";
import { getServerUser } from "@/lib/auth";
import { sendTaskCreatedEmail } from "@/lib/email";

const prioritySchema = z.enum(["low", "medium", "high", "urgent"]);

const CreateBody = z.object({
  boardId: z.string().uuid(),
  orgId: z.string().uuid().optional(),
  workspaceId: z.string().uuid().optional(),
  columnId: z.string().uuid(),
  title: z.string().min(1).max(200),
  description: z.string().max(4000).optional().nullable(),
  priority: prioritySchema.optional(),
  assigneeUserId: z.string().uuid().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  dueDate: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const json = await req.json();
    const parsed = CreateBody.parse(json);
    const {
      boardId,
      orgId,
      workspaceId,
      columnId,
      title,
      description,
      priority,
      assigneeUserId,
      customerId,
      dueDate,
    } = parsed;

    // Validate board exists and get workspaceId for customer validation
    const [boardRow] = await db
      .select({ workspaceId: boards.workspaceId })
      .from(boards)
      .where(eq(boards.id, boardId))
      .limit(1);
    if (!boardRow) {
      return NextResponse.json({ ok: false, error: "Board not found" }, { status: 404 });
    }
    const boardWorkspaceId = boardRow.workspaceId;

    if (customerId) {
      const [cust] = await db
        .select({ id: customers.id, workspaceId: customers.workspaceId })
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      if (!cust || cust.workspaceId !== boardWorkspaceId) {
        return NextResponse.json(
          { ok: false, error: "Customer not found or does not belong to this board's workspace" },
          { status: 400 }
        );
      }
    }

    // position = end of the column
    const [{ c }] = await db
      .select({ c: count() })
      .from(tasks)
      .where(and(eq(tasks.boardId, boardId), eq(tasks.columnId, columnId)));

    const inserted = await db
      .insert(tasks)
      .values({
        boardId,
        orgId: orgId ?? null,
        workspaceId: workspaceId ?? null,
        columnId,
        title,
        description: description ?? null,
        priority: priority ?? "medium",
        assigneeUserId: assigneeUserId ?? null,
        customerId: customerId ?? null,
        dueDate: dueDate ? new Date(dueDate) : null,
        position: Number(c),
      })
      .returning({
        id: tasks.id,
        title: tasks.title,
        description: tasks.description,
        columnId: tasks.columnId,
        position: tasks.position,
        priority: tasks.priority,
        assigneeUserId: tasks.assigneeUserId,
        customerId: tasks.customerId,
        dueDate: tasks.dueDate,
      });

    const task = inserted[0];

    // Send email to customer when task is created (fire-and-forget, do not block)
    if (customerId && task) {
      const [cust] = await db
        .select({ email: customers.email, customerName: customers.customerName })
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      const [boardRow] = await db
        .select({ name: boards.name })
        .from(boards)
        .where(eq(boards.id, boardId))
        .limit(1);
      const [creatorProfile] = await db
        .select({ displayName: profiles.displayName })
        .from(profiles)
        .where(eq(profiles.userId, user.id))
        .limit(1);
      if (cust?.email) {
        sendTaskCreatedEmail({
          recipientEmail: cust.email,
          customerName: cust.customerName,
          taskTitle: title,
          creatorName: creatorProfile?.displayName ?? "Someone",
          boardName: boardRow?.name,
        }).catch((err) => console.error("[Tasks] Failed to send task-created email:", err));
      }
    }

    // Create in-app notifications (fire-and-forget, do not block)
    const createNotification = async (recipientUserId: string, title: string) => {
      try {
        await db.insert(notifications).values({
          recipientUserId,
          type: "task_created",
          title,
          body: null,
          meta: { taskId: task.id, boardId },
          entityType: "task",
          entityId: task.id,
        });
      } catch (err) {
        console.error("[Tasks] Failed to create notification:", err);
      }
    };
    if (assigneeUserId) {
      await createNotification(assigneeUserId, `Task created: ${title}`);
    }
    if (customerId) {
      const [cust] = await db
        .select({ userId: customers.userId })
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      if (cust?.userId) {
        await createNotification(cust.userId, `Task created: ${title}`);
      }
    }

    return NextResponse.json({ ok: true, task });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 400 });
  }
}

