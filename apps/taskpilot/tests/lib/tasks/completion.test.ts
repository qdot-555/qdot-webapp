import { describe, expect, it } from "vitest";
import { completedAtForTransition, pickDefaultBacklogColumn, pickDefaultDoneColumn } from "@/lib/tasks/completion";

const now = new Date("2026-08-15T12:00:00.000Z");
const existing = new Date("2026-01-01T00:00:00.000Z");

describe("completedAtForTransition", () => {
  it("sets now when entering done with no timestamp", () => {
    expect(completedAtForTransition("active", "done", null, now)).toEqual(now);
  });

  it("keeps existing when entering done already completed", () => {
    expect(completedAtForTransition("active", "done", existing, now)).toEqual(existing);
  });

  it("keeps existing on done to done", () => {
    expect(completedAtForTransition("done", "done", existing, now)).toEqual(existing);
  });

  it("clears when leaving done", () => {
    expect(completedAtForTransition("done", "active", existing, now)).toBeNull();
  });

  it("keeps when staying in non-done", () => {
    expect(completedAtForTransition("backlog", "active", existing, now)).toEqual(existing);
    expect(completedAtForTransition("active", "active", null, now)).toBeNull();
  });
});

describe("pickDefaultDoneColumn", () => {
  it("picks lowest position done column", () => {
    const picked = pickDefaultDoneColumn([
      { id: "b", columnKind: "done", position: 4 },
      { id: "a", columnKind: "done", position: 2 },
      { id: "c", columnKind: "active", position: 0 },
    ]);
    expect(picked?.id).toBe("a");
  });

  it("returns null when no done column", () => {
    expect(pickDefaultDoneColumn([{ id: "c", columnKind: "active", position: 0 }])).toBeNull();
  });
});

describe("pickDefaultBacklogColumn", () => {
  it("picks lowest position To Do column", () => {
    const picked = pickDefaultBacklogColumn([
      { id: "b", columnKind: "backlog", position: 3 },
      { id: "a", columnKind: "backlog", position: 0 },
      { id: "c", columnKind: "done", position: 4 },
    ]);
    expect(picked?.id).toBe("a");
  });

  it("returns null when no To Do column", () => {
    expect(pickDefaultBacklogColumn([{ id: "c", columnKind: "done", position: 0 }])).toBeNull();
  });
});
