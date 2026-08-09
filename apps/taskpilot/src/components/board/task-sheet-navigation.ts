import type { TaskSheetTab } from "@/components/board/board-types";

export type TaskSheetNavigation = {
  tab: TaskSheetTab;
  focusComments: boolean;
};

/**
 * Maps URL / notification tab values onto the current sheet tabs.
 * Legacy `comments` opens Overview and signals scroll/focus on the comments section.
 * Legacy `details` maps to Overview with no focus intent.
 */
export function resolveTaskSheetNavigation(
  raw: string | null | undefined
): TaskSheetNavigation {
  if (raw === "comments") {
    return { tab: "overview", focusComments: true };
  }
  if (raw === "details") {
    return { tab: "overview", focusComments: false };
  }
  if (raw === "overview" || raw === "time" || raw === "activity") {
    return { tab: raw, focusComments: false };
  }
  return { tab: "overview", focusComments: false };
}
