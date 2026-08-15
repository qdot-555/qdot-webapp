import { describe, expect, it } from "vitest";
import { countEligibleHandoffBoards, shouldOfferBoardHandoff } from "@/lib/tasks/handoff-prompt";

const offer = {
  persistSucceeded: true,
  readOnly: false,
  fromKind: "active",
  toKind: "done",
  otherEligibleBoardCount: 2,
  skipBoardIds: [] as string[],
  currentBoardId: "board-a",
};

describe("shouldOfferBoardHandoff", () => {
  it("offers after a successful first enter-done", () => {
    expect(shouldOfferBoardHandoff(offer)).toBe(true);
  });

  it("skips when persist failed or workflow blocked", () => {
    expect(shouldOfferBoardHandoff({ ...offer, persistSucceeded: false })).toBe(false);
  });

  it("skips readOnly (portal)", () => {
    expect(shouldOfferBoardHandoff({ ...offer, readOnly: true })).toBe(false);
  });

  it("skips done to done", () => {
    expect(shouldOfferBoardHandoff({ ...offer, fromKind: "done" })).toBe(false);
  });

  it("skips non-done destinations", () => {
    expect(shouldOfferBoardHandoff({ ...offer, toKind: "active" })).toBe(false);
  });

  it("skips when there are no other boards", () => {
    expect(shouldOfferBoardHandoff({ ...offer, otherEligibleBoardCount: 0 })).toBe(false);
  });

  it("skips when the current board is on the skip list", () => {
    expect(
      shouldOfferBoardHandoff({ ...offer, skipBoardIds: ["board-a"] })
    ).toBe(false);
  });
});

describe("countEligibleHandoffBoards", () => {
  it("counts other boards that have a To Do column", () => {
    expect(
      countEligibleHandoffBoards(
        [
          { id: "board-a", todoColumn: { id: "t1" } },
          { id: "board-b", todoColumn: { id: "t2" } },
          { id: "board-c", todoColumn: null },
        ],
        "board-a"
      )
    ).toBe(1);
  });
});
