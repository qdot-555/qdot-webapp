import { describe, expect, it } from "vitest";
import { mayBeCollaborationPage, resolveCollaborationContext, type ContextPartner } from "@/lib/tasks/collaboration-context";

// Which partner the workspace dropdown names. Org ids, board ids and task ids are uuids.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const APPLE = id(1);
const THIRD = id(2);
const BOARD_APPLE = id(10);
const BOARD_MIXED = id(11);
const OWN_BOARD = id(12);
const T_APPLE = id(20);
const T_THIRD = id(21);
const T_OWN = id(22);

const partners: ContextPartner[] = [
  { id: APPLE, name: "apple", incomingTaskIds: [T_APPLE], incomingBoardIds: [BOARD_APPLE, BOARD_MIXED] },
  // A deeper task: its board belongs to an org further up, but it is listed under the partner that delegated it.
  { id: THIRD, name: "3rd party", incomingTaskIds: [T_THIRD], incomingBoardIds: [BOARD_MIXED] },
];
const name = (c: ReturnType<typeof resolveCollaborationContext>) => (c.kind === "partner" ? c.partner.name : c.kind);

describe("resolveCollaborationContext", () => {
  it("a partner's screen names that partner; an unknown org id names nobody", () => {
    expect(name(resolveCollaborationContext(`/collaborations/${APPLE}`, null, partners))).toBe("apple");
    expect(name(resolveCollaborationContext(`/collaborations/${id(99)}`, null, partners))).toBe("none");
  });

  it("the delegated board names the partner that delegated its tasks", () => {
    expect(name(resolveCollaborationContext(`/collaborations/board/${BOARD_APPLE}`, null, partners))).toBe("apple");
  });

  it("a board holding tasks from two partners is neutral, unless the open task settles it", () => {
    expect(name(resolveCollaborationContext(`/collaborations/board/${BOARD_MIXED}`, null, partners))).toBe("neutral");
    expect(name(resolveCollaborationContext(`/collaborations/board/${BOARD_MIXED}`, T_THIRD, partners))).toBe("3rd party");
    expect(name(resolveCollaborationContext(`/collaborations/board/${BOARD_MIXED}`, T_APPLE, partners))).toBe("apple");
  });

  it("an unknown delegated board (not yet in the cached list) is neutral, never another org's name", () => {
    expect(name(resolveCollaborationContext(`/collaborations/board/${id(98)}`, null, partners))).toBe("neutral");
    expect(name(resolveCollaborationContext(`/collaborations/board/${id(98)}`, "not-a-uuid", partners))).toBe("neutral");
  });

  it("the full-window task switches only for a task delegated to the caller", () => {
    expect(name(resolveCollaborationContext(`/tasks/${T_APPLE}`, null, partners))).toBe("apple");
    expect(name(resolveCollaborationContext(`/tasks/${T_OWN}`, null, partners))).toBe("none");
  });

  it("own boards, the dashboard and the collaboration landing keep the workspace", () => {
    for (const path of [`/board/${OWN_BOARD}`, "/dashboard", "/collaborations", "/settings/team", null]) {
      expect(name(resolveCollaborationContext(path, T_APPLE, partners))).toBe("none");
    }
  });

  it("with no partners loaded, nothing is named", () => {
    expect(name(resolveCollaborationContext(`/collaborations/${APPLE}`, null, []))).toBe("none");
    expect(name(resolveCollaborationContext(`/tasks/${T_APPLE}`, null, []))).toBe("none");
  });

  it("only collaboration screens and task pages need the partner list", () => {
    expect(mayBeCollaborationPage(`/collaborations/${APPLE}`)).toBe(true);
    expect(mayBeCollaborationPage(`/collaborations/board/${BOARD_APPLE}`)).toBe(true);
    expect(mayBeCollaborationPage(`/tasks/${T_APPLE}`)).toBe(true);
    expect(mayBeCollaborationPage("/collaborations")).toBe(false);
    expect(mayBeCollaborationPage(`/board/${OWN_BOARD}`)).toBe(false);
    expect(mayBeCollaborationPage("/dashboard")).toBe(false);
  });
});
