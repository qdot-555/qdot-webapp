import { describe, expect, it } from "vitest";
import {
  CLONE_TASK_NO_TODO_COLUMN,
  resolveCloneDestinationColumn,
} from "@/lib/clone/task";

describe("resolveCloneDestinationColumn", () => {
  it("picks the lowest-position backlog column", () => {
    const dest = resolveCloneDestinationColumn([
      { id: "doing", columnKind: "active", position: 1 },
      { id: "todo-b", columnKind: "backlog", position: 3 },
      { id: "todo-a", columnKind: "backlog", position: 0 },
      { id: "done", columnKind: "done", position: 4 },
    ]);
    expect(dest.id).toBe("todo-a");
  });

  it("throws when the board has no To Do column", () => {
    expect(() =>
      resolveCloneDestinationColumn([
        { id: "doing", columnKind: "active", position: 0 },
        { id: "done", columnKind: "done", position: 1 },
      ])
    ).toThrow(CLONE_TASK_NO_TODO_COLUMN);
  });
});
