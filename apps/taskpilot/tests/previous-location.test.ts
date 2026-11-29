import { afterEach, describe, expect, it } from "vitest";
import { cameFrom, recordLocation, resetLocations } from "@/lib/navigation/previous-location";

// "Back" to a known page pops history only when that page is really the one before; otherwise it
// replaces (never pushes), so the header's Back never circles board ↔ split view.

describe("previous in-app location", () => {
  afterEach(() => resetLocations());

  it("matches the page before by path and open task", () => {
    recordLocation("/board/b1?task=t1&tab=time");
    recordLocation("/tasks/t1/split?with=s1");
    expect(cameFrom("/board/b1?task=t1")).toBe(true);
    expect(cameFrom("/board/b1?task=t2")).toBe(false);
    expect(cameFrom("/board/b2?task=t1")).toBe(false);
  });

  it("knows nothing after a fresh load", () => {
    recordLocation("/tasks/t1/split?with=s1");
    expect(cameFrom("/board/b1?task=t1")).toBe(false);
  });

  it("ignores re-recording the same location", () => {
    recordLocation("/collaborations/board/p1");
    recordLocation("/tasks/t1/split?with=s1&back=%2Fcollaborations%2Fboard%2Fp1");
    recordLocation("/tasks/t1/split?with=s1&back=%2Fcollaborations%2Fboard%2Fp1");
    expect(cameFrom("/collaborations/board/p1")).toBe(true);
  });
});
