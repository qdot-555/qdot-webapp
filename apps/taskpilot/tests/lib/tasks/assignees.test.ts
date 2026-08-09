import { describe, expect, it } from "vitest";
import {
  assigneeSetsEqual,
  diffAssignees,
} from "@/lib/tasks/assignees";
import { TASK_ASSIGNEES } from "@/config/task-assignees";
import { TaskFormSchema } from "@/lib/task-form-schema";
import { applyBoardFilters } from "@/lib/board-filters";
import type { TaskDTO } from "@/components/board/board-types";

describe("diffAssignees", () => {
  it("detects added and removed ids regardless of order", () => {
    expect(diffAssignees(["a", "b"], ["b", "c"])).toEqual({
      added: ["c"],
      removed: ["a"],
    });
  });

  it("returns empty diffs when sets match", () => {
    expect(diffAssignees(["a", "b"], ["b", "a"])).toEqual({
      added: [],
      removed: [],
    });
  });

  it("treats empty previous as all added", () => {
    expect(diffAssignees([], ["x", "y"])).toEqual({
      added: ["x", "y"],
      removed: [],
    });
  });

  it("treats empty next as all removed", () => {
    expect(diffAssignees(["x", "y"], [])).toEqual({
      added: [],
      removed: ["x", "y"],
    });
  });
});

describe("assigneeSetsEqual", () => {
  it("ignores order", () => {
    expect(assigneeSetsEqual(["a", "b"], ["b", "a"])).toBe(true);
  });

  it("returns false when membership differs", () => {
    expect(assigneeSetsEqual(["a"], ["a", "b"])).toBe(false);
  });
});

describe("TASK_ASSIGNEES config + form schema", () => {
  it("exposes maxPerTask of 5", () => {
    expect(TASK_ASSIGNEES.maxPerTask).toBe(5);
  });

  it("rejects more than maxPerTask assignees in the form schema", () => {
    const ids = Array.from(
      { length: TASK_ASSIGNEES.maxPerTask + 1 },
      (_, i) => `00000000-0000-4000-8000-00000000000${i}`
    );
    const result = TaskFormSchema.safeParse({
      title: "T",
      columnId: "00000000-0000-4000-8000-000000000099",
      assigneeUserIds: ids,
    });
    expect(result.success).toBe(false);
  });

  it("accepts up to maxPerTask assignees", () => {
    const ids = Array.from(
      { length: TASK_ASSIGNEES.maxPerTask },
      (_, i) => `00000000-0000-4000-8000-00000000000${i}`
    );
    const result = TaskFormSchema.safeParse({
      title: "T",
      columnId: "00000000-0000-4000-8000-000000000099",
      assigneeUserIds: ids,
    });
    expect(result.success).toBe(true);
  });
});

describe("applyBoardFilters multi-assignee", () => {
  const tasks: TaskDTO[] = [
    {
      id: "1",
      title: "Solo Alice",
      columnId: "c1",
      assignees: [{ userId: "alice", displayName: "Alice", avatarUrl: null }],
    },
    {
      id: "2",
      title: "Alice and Bob",
      columnId: "c1",
      assignees: [
        { userId: "alice", displayName: "Alice", avatarUrl: null },
        { userId: "bob", displayName: "Bob", avatarUrl: null },
      ],
    },
    {
      id: "3",
      title: "Unassigned",
      columnId: "c1",
      assignees: [],
    },
  ];

  const empty = {
    searchQuery: "",
    assignee: null as string | null,
    priority: null,
    customerId: null,
    due: null,
  };

  it("matches tasks where the person is any assignee", () => {
    const result = applyBoardFilters(tasks, { ...empty, assignee: "alice" });
    expect(result.map((t) => t.id).sort()).toEqual(["1", "2"]);
  });

  it("matches unassigned when assignees array is empty", () => {
    const result = applyBoardFilters(tasks, {
      ...empty,
      assignee: "__unassigned__",
    });
    expect(result.map((t) => t.id)).toEqual(["3"]);
  });

  it("filters Bob only to the co-assigned task", () => {
    const result = applyBoardFilters(tasks, { ...empty, assignee: "bob" });
    expect(result.map((t) => t.id)).toEqual(["2"]);
  });
});
