import type { TaskSheetTab } from "@/components/board/board-types";

export type TaskSheetNavigation = {
  tab: TaskSheetTab;
  focusComments: boolean;
};

/**
 * Maps URL / notification tab values onto the current sheet tabs.
 * `conversation` and legacy `comments` open Overview and focus the conversation.
 */
export function resolveTaskSheetNavigation(
  raw: string | null | undefined
): TaskSheetNavigation {
  if (raw === "comments" || raw === "conversation") {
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

export function isTaskFullWindowView(raw: string | null | undefined): boolean {
  return raw === "full";
}
