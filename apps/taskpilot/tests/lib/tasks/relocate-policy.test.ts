import { describe, expect, it } from "vitest";
import {
  RelocateBodySchema,
  RELOCATE_ERRORS,
  evaluateRelocate,
  relocateSkipsTargetWorkflow,
  undoRelocateUsesSameApi,
  lockBoardIdsInOrder,
  TASK_PATCH_BOARD_ID_ERROR,
  taskPatchRejectsBoardId,
} from "@/lib/tasks/relocate-policy";

const targetColumns = [
  { id: "todo", columnKind: "backlog", position: 0 },
  { id: "done-early", columnKind: "done", position: 1 },
  { id: "done-late", columnKind: "done", position: 4 },
];

const base = {
  sourceBoardId: "board-a",
  targetBoardId: "board-b",
  sourceWorkspaceId: "ws-1",
  targetWorkspaceId: "ws-1",
  canWriteSource: true,
  canWriteTarget: true,
  targetExists: true,
  targetColumns,
};

describe("evaluateRelocate", () => {
  it("defaults to the lowest-position To Do column", () => {
    const result = evaluateRelocate(base);
    expect(result).toEqual({ ok: true, toColumnId: "todo" });
  });

  it("accepts an explicit column on the target, including Done (undo)", () => {
    const result = evaluateRelocate({ ...base, toColumnId: "done-late" });
    expect(result).toEqual({ ok: true, toColumnId: "done-late" });
  });

  it("rejects same board", () => {
    expect(evaluateRelocate({ ...base, targetBoardId: "board-a" })).toEqual({
      ok: false,
      ...RELOCATE_ERRORS.sameBoard,
    });
  });

  it("rejects other workspace", () => {
    expect(evaluateRelocate({ ...base, targetWorkspaceId: "ws-2" })).toEqual({
      ok: false,
      ...RELOCATE_ERRORS.otherWorkspace,
    });
  });

  it("rejects missing write on either board", () => {
    expect(evaluateRelocate({ ...base, canWriteSource: false })).toEqual({
      ok: false,
      ...RELOCATE_ERRORS.forbidden,
    });
    expect(evaluateRelocate({ ...base, canWriteTarget: false })).toEqual({
      ok: false,
      ...RELOCATE_ERRORS.forbidden,
    });
  });

  it("rejects missing target", () => {
    expect(evaluateRelocate({ ...base, targetExists: false })).toEqual({
      ok: false,
      ...RELOCATE_ERRORS.notFound,
    });
  });

  it("rejects when the target has no To Do column", () => {
    expect(
      evaluateRelocate({
        ...base,
        targetColumns: [{ id: "done-early", columnKind: "done", position: 1 }],
      })
    ).toEqual({ ok: false, ...RELOCATE_ERRORS.noTodo });
  });

  it("rejects a column that is not on the target board", () => {
    expect(evaluateRelocate({ ...base, toColumnId: "other-col" })).toEqual({
      ok: false,
      ...RELOCATE_ERRORS.columnNotOnTarget,
    });
  });
});

describe("relocate contracts", () => {
  it("skips target workflow", () => {
    expect(relocateSkipsTargetWorkflow()).toBe(true);
  });

  it("undo uses the same API", () => {
    expect(undoRelocateUsesSameApi()).toBe(true);
  });

  it("locks boards in lexicographic order", () => {
    expect(lockBoardIdsInOrder("b", "a")).toEqual(["a", "b"]);
    expect(lockBoardIdsInOrder("a", "a")).toEqual(["a", "a"]);
  });

  it("parses relocate body", () => {
    expect(RelocateBodySchema.parse({ targetBoardId: "11111111-1111-4111-8111-111111111111" })).toEqual({
      targetBoardId: "11111111-1111-4111-8111-111111111111",
    });
  });

  it("rejects PATCH boardId in favor of relocate", () => {
    expect(taskPatchRejectsBoardId({ boardId: "11111111-1111-4111-8111-111111111111" })).toBe(true);
    expect(taskPatchRejectsBoardId({})).toBe(false);
    expect(TASK_PATCH_BOARD_ID_ERROR).toContain("relocate");
  });
});
