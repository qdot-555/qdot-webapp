import { describe, expect, it } from "vitest";
import {
  evaluateColumnDelete,
  LAST_COLUMN_DELETE_ERROR,
  LAST_DONE_COLUMN_DELETE_ERROR,
  LAST_TODO_COLUMN_DELETE_ERROR,
  completedAtAfterColumnDelete,
} from "@/lib/tasks/column-delete-policy";

const cols = [
  { id: "todo", columnKind: "backlog", position: 0 },
  { id: "doing", columnKind: "active", position: 1 },
  { id: "done", columnKind: "done", position: 2 },
];

describe("evaluateColumnDelete", () => {
  it("rejects the last column", () => {
    const result = evaluateColumnDelete([{ id: "only", columnKind: "done", position: 0 }], "only");
    expect(result).toEqual({
      ok: false,
      error: LAST_COLUMN_DELETE_ERROR,
      status: 400,
    });
  });

  it("rejects deleting the last To Do column", () => {
    const result = evaluateColumnDelete(cols, "todo");
    expect(result).toEqual({
      ok: false,
      error: LAST_TODO_COLUMN_DELETE_ERROR,
      status: 400,
    });
  });

  it("rejects deleting the last done column", () => {
    const result = evaluateColumnDelete(cols, "done");
    expect(result).toEqual({
      ok: false,
      error: LAST_DONE_COLUMN_DELETE_ERROR,
      status: 400,
    });
  });

  it("rehomes extra To Do to remaining To Do with lowest position", () => {
    const result = evaluateColumnDelete(
      [
        ...cols,
        { id: "todo-extra", columnKind: "backlog", position: 3 },
      ],
      "todo-extra"
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rehomeColumnId).toBe("todo");
      expect(result.rehomeKind).toBe("backlog");
    }
  });

  it("rehomes extra done to remaining done with lowest position", () => {
    const result = evaluateColumnDelete(
      [
        ...cols,
        { id: "done-extra", columnKind: "done", position: 3 },
      ],
      "done-extra"
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rehomeColumnId).toBe("done");
      expect(result.rehomeKind).toBe("done");
    }
  });

  it("rehomes a non-done column to the first remaining column", () => {
    const result = evaluateColumnDelete(cols, "doing");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rehomeColumnId).toBe("todo");
    }
  });

  it("returns 404 for unknown column", () => {
    const result = evaluateColumnDelete(cols, "missing");
    expect(result.status).toBe(404);
  });
});

describe("completedAtAfterColumnDelete", () => {
  const now = new Date("2026-08-15T12:00:00.000Z");
  const existing = new Date("2026-01-01T00:00:00.000Z");

  it("keeps completed when rehoming done to done", () => {
    expect(
      completedAtAfterColumnDelete({
        taskCompletedAt: existing,
        fromKind: "done",
        toKind: "done",
        now,
      })
    ).toEqual(existing);
  });

  it("clears completed when rehoming done onto active", () => {
    expect(
      completedAtAfterColumnDelete({
        taskCompletedAt: existing,
        fromKind: "done",
        toKind: "active",
        now,
      })
    ).toBeNull();
  });

  it("sets completed when rehoming active onto done", () => {
    expect(
      completedAtAfterColumnDelete({
        taskCompletedAt: null,
        fromKind: "active",
        toKind: "done",
        now,
      })
    ).toEqual(now);
  });
});
