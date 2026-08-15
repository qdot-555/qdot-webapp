import { describe, expect, it } from "vitest";
import { resolveTaskSheetNavigation } from "@/components/board/task-sheet-navigation";

describe("task sheet conversation deep links", () => {
  it("focuses conversation for tab=conversation and legacy tab=comments", () => {
    expect(resolveTaskSheetNavigation("conversation")).toEqual({
      tab: "overview",
      focusComments: true,
    });
    expect(resolveTaskSheetNavigation("comments")).toEqual({
      tab: "overview",
      focusComments: true,
    });
  });

  it("does not focus conversation for other tabs", () => {
    expect(resolveTaskSheetNavigation("activity").focusComments).toBe(false);
    expect(resolveTaskSheetNavigation("time").focusComments).toBe(false);
  });
});
