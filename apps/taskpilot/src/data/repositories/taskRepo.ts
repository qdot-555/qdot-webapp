import { tasks } from "@/db/schema";
import { db } from "../store";
import type { CreateTaskInput, TaskRepo } from "@/domain/task/service";
import { syncTaskAssignees } from "@/lib/tasks/assignees";

export class DrizzleTaskRepo implements TaskRepo {
  async create(input: CreateTaskInput) {
    const [row] = await db
      .insert(tasks)
      .values({
        orgId: input.orgId,
        boardId: input.boardId,
        columnId: input.columnId,
        title: input.title,
        description: input.description,
        priority: input.priority ?? "medium",
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
      })
      .returning({ id: tasks.id });

    if (input.assigneeUserIds && input.assigneeUserIds.length > 0) {
      await syncTaskAssignees(db, row.id, input.assigneeUserIds);
    }

    return { id: row.id };
  }
}
