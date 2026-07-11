import { describe, expect, it } from "vitest";
import {
  evaluateColumnTransition,
  formatTransitionDenial,
  type TransitionEdge,
} from "@/lib/workflow-rules";

const todo = "col-todo";
const inProgress = "col-in-progress";
const done = "col-done";

const linearFlow: TransitionEdge[] = [
  { fromColumnId: todo, toColumnId: inProgress },
  { fromColumnId: inProgress, toColumnId: done },
];

describe("evaluateColumnTransition", () => {
  it("allows same-column moves", () => {
    expect(evaluateColumnTransition(todo, todo, linearFlow)).toEqual({
      allowed: true,
    });
  });

  it("allows all moves when no workflow edges are configured", () => {
    expect(evaluateColumnTransition(todo, done, [])).toEqual({ allowed: true });
    expect(evaluateColumnTransition(done, todo, [])).toEqual({ allowed: true });
  });

  it("allows an explicit transition edge", () => {
    expect(evaluateColumnTransition(todo, inProgress, linearFlow)).toEqual({
      allowed: true,
    });
  });

  it("denies a missing transition edge", () => {
    expect(evaluateColumnTransition(todo, done, linearFlow)).toEqual({
      allowed: false,
      denial: {
        code: "WORKFLOW_NOT_ALLOWED",
        fromColumnId: todo,
        toColumnId: done,
      },
    });
  });

  it("denies reverse transitions when not configured", () => {
    expect(evaluateColumnTransition(done, inProgress, linearFlow)).toEqual({
      allowed: false,
      denial: {
        code: "WORKFLOW_NOT_ALLOWED",
        fromColumnId: done,
        toColumnId: inProgress,
      },
    });
  });
});

describe("formatTransitionDenial", () => {
  const names = new Map([
    [todo, "To Do"],
    [inProgress, "In Progress"],
    [done, "Done"],
  ]);

  it("formats WORKFLOW_NOT_ALLOWED with column names", () => {
    expect(
      formatTransitionDenial(
        {
          code: "WORKFLOW_NOT_ALLOWED",
          fromColumnId: todo,
          toColumnId: done,
        },
        names
      )
    ).toBe("Workflow does not allow moving from To Do to Done.");
  });

  it("falls back when a column name is missing", () => {
    expect(
      formatTransitionDenial(
        {
          code: "WORKFLOW_NOT_ALLOWED",
          fromColumnId: "unknown-from",
          toColumnId: "unknown-to",
        },
        names
      )
    ).toBe("Workflow does not allow moving from current status to target status.");
  });
});
