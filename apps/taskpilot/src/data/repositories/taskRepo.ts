import { tasks } from "@/db/schema";
import { db } from "../store";
import type { CreateTaskInput, TaskRepo } from "@/domain/task/service";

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
        assigneeUserId: input.assigneeUserId ?? null,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
      })
      .returning({ id: tasks.id });
    return { id: row.id };
  }
}

