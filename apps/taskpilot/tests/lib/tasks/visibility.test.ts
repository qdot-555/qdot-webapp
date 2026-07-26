import { describe, expect, it } from "vitest";
import { canViewAllTasks } from "@/lib/auth/roles";
import { restrictTasksWhere, taskAssigneeVisibilityCondition } from "@/lib/tasks/visibility";
import { eq } from "drizzle-orm";
import { tasks } from "@/db/schema";

describe("canViewAllTasks", () => {
  it("allows owner and admin", () => {
    expect(canViewAllTasks("owner")).toBe(true);
    expect(canViewAllTasks("admin")).toBe(true);
  });

  it("restricts member and viewer", () => {
    expect(canViewAllTasks("member")).toBe(false);
    expect(canViewAllTasks("viewer")).toBe(false);
  });
});

describe("taskAssigneeVisibilityCondition", () => {
  it("returns a SQL fragment", () => {
    const cond = taskAssigneeVisibilityCondition(
      "00000000-0000-4000-8000-000000000002"
    );
    expect(cond).toBeTruthy();
  });
});

describe("restrictTasksWhere", () => {
  const boardId = "00000000-0000-4000-8000-000000000001";
  const userId = "00000000-0000-4000-8000-000000000002";
  const base = eq(tasks.boardId, boardId);

  it("returns the base filter unchanged for owners", () => {
    const where = restrictTasksWhere({
      role: "owner",
      userId,
      base,
    });
    expect(where).toBe(base);
  });

  it("returns the base filter unchanged for admins", () => {
    const where = restrictTasksWhere({
      role: "admin",
      userId,
      base,
    });
    expect(where).toBe(base);
  });

  it("combines base with an assignee predicate for members", () => {
    const where = restrictTasksWhere({
      role: "member",
      userId,
      base,
    });
    expect(where).not.toBe(base);
    expect(where).toBeTruthy();
  });

  it("combines base with an assignee predicate for viewers", () => {
    const where = restrictTasksWhere({
      role: "viewer",
      userId,
      base,
    });
    expect(where).not.toBe(base);
    expect(where).toBeTruthy();
  });

  it("returns only the assignee predicate when base is undefined for members", () => {
    const where = restrictTasksWhere({
      role: "member",
      userId,
      base: undefined,
    });
    expect(where).toBeTruthy();
  });
});
