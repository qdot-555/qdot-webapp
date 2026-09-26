export const CHAT_VIEW_MODES = ["compact", "expanded", "fullscreen"] as const;

export type ChatViewMode = (typeof CHAT_VIEW_MODES)[number];

export interface AssistantThread {
  id: string;
  workspaceId: string;
  title: string | null;
  updatedAt: string;
}

export const CHAT_VIEW_LABEL: Record<ChatViewMode, string> = {
  compact: "Compact",
  expanded: "Expanded",
  fullscreen: "Full-screen",
};

const STORAGE_KEY = "taskpilot.chat.view-mode";

export function isChatViewMode(value: string | null): value is ChatViewMode {
  return value === "compact" || value === "expanded" || value === "fullscreen";
}

export function readChatViewMode(): ChatViewMode {
  if (typeof window === "undefined") return "expanded";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isChatViewMode(stored) ? stored : "expanded";
  } catch {
    return "expanded";
  }
}

export function writeChatViewMode(mode: ChatViewMode): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
}

/** Frame sizes from the Stitch compact / expanded / full-screen screens. */
export function chatFrameClass(mode: ChatViewMode, mobile: boolean): string {
  if (mode === "fullscreen") {
    return "inset-0 h-dvh w-full rounded-none";
  }
  if (mode === "expanded") {
    return mobile
      ? "inset-x-0 bottom-0 h-[min(94dvh,880px)] rounded-t-2xl pb-[env(safe-area-inset-bottom)]"
      : "left-1/2 top-1/2 h-[min(880px,94dvh)] w-[min(1040px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl";
  }
  return mobile
    ? "inset-x-0 bottom-0 h-[min(85dvh,670px)] rounded-t-2xl pb-[env(safe-area-inset-bottom)]"
    : "bottom-4 right-4 h-[min(670px,92dvh)] w-[min(412px,calc(100vw-1.5rem))] rounded-2xl";
}
