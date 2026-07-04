import { describe, expect, it } from "vitest";

/**
 * Status changes stay on the same board: the target column must belong to the task's board.
 * (Mirrors validation in PATCH /api/tasks/[taskId].)
 */
function assertColumnOnBoard(
  column: { boardId: string } | null | undefined,
  boardId: string
): { ok: true } | { ok: false; error: string } {
  if (!column) return { ok: false, error: "Target column not found" };
  if (column.boardId !== boardId) {
    return { ok: false, error: "Column does not belong to this board" };
  }
  return { ok: true };
}

describe("status column validation", () => {
  const boardId = "board-a";
  const otherBoardId = "board-b";

  it("accepts a column on the same board", () => {
    expect(assertColumnOnBoard({ boardId }, boardId)).toEqual({ ok: true });
  });

  it("rejects a missing column", () => {
    expect(assertColumnOnBoard(null, boardId)).toEqual({
      ok: false,
      error: "Target column not found",
    });
  });

  it("rejects a column from another board", () => {
    expect(assertColumnOnBoard({ boardId: otherBoardId }, boardId)).toEqual({
      ok: false,
      error: "Column does not belong to this board",
    });
  });
});
