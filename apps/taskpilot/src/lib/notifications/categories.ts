/**
 * Browser-push categories users can opt into independently.
 * In-app bell still receives all types; this gates OS / Web Push only.
 */

export const BROWSER_PUSH_CATEGORIES = [
  "messages",
  "tasks",
  "mentions",
  "invitations",
] as const;

export type BrowserPushCategory = (typeof BROWSER_PUSH_CATEGORIES)[number];

export type BrowserPushCategoryPrefs = Partial<
  Record<BrowserPushCategory, boolean>
>;

export type NotificationPreferences = {
  /** Per-category Web Push (OS) alerts. Omit / true = enabled. */
  browserPush?: BrowserPushCategoryPrefs;
};

export const BROWSER_PUSH_CATEGORY_LABELS: Record<
  BrowserPushCategory,
  { label: string; description: string }
> = {
  messages: {
    label: "Messages",
    description: "Direct and group chat messages",
  },
  tasks: {
    label: "Tasks",
    description: "Task assignments and conversation replies",
  },
  mentions: {
    label: "Mentions",
    description: "When someone @mentions you",
  },
  invitations: {
    label: "Invitations",
    description: "Organization invite alerts",
  },
};

/** Default: all categories on until the user turns one off. */
export function defaultBrowserPushPrefs(): Record<BrowserPushCategory, boolean> {
  return {
    messages: true,
    tasks: true,
    mentions: true,
    invitations: true,
  };
}

export function mergeBrowserPushPrefs(
  prefs?: BrowserPushCategoryPrefs | null
): Record<BrowserPushCategory, boolean> {
  return { ...defaultBrowserPushPrefs(), ...(prefs ?? {}) };
}

/** Map a notification `type` string to a user-facing category. */
export function notificationTypeToCategory(
  type: string
): BrowserPushCategory | null {
  if (type === "org_chat_message") return "messages";
  if (
    type === "task_created" ||
    type === "task_conversation_message" ||
    type === "task_comment"
  ) {
    return "tasks";
  }
  if (
    type === "mention_conversation_message" ||
    type === "mention_description" ||
    type === "mention_comment"
  ) {
    return "mentions";
  }
  if (type === "invitation") return "invitations";
  return null;
}

/** Whether Web Push should be queued for this type given user prefs. */
export function shouldDeliverBrowserPush(
  type: string,
  prefs?: BrowserPushCategoryPrefs | null
): boolean {
  const category = notificationTypeToCategory(type);
  if (!category) return true; // unknown types: deliver (safe default)
  const merged = mergeBrowserPushPrefs(prefs);
  return merged[category] !== false;
}
