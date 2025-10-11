export type CreateTaskInput = {
  orgId: string;
  boardId: string;
  columnId: string;
  title: string;
  description?: string;
  priority?: "low" | "medium" | "high" | "urgent";
  assigneeUserId?: string | null;
  dueDate?: Date | null;
};

export interface TaskRepo {
  create(input: CreateTaskInput): Promise<{ id: string }>; 
}

export class TaskService {
  constructor(private repo: TaskRepo) {}
  async create(input: CreateTaskInput) {
    return this.repo.create(input);
  }
}

