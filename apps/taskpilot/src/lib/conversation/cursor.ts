export const CONVERSATION_PAGE_DEFAULT = 50;
export const CONVERSATION_PAGE_MAX = 50;

export type ConversationCursor = {
  createdAt: string;
  id: string;
};

export function encodeConversationCursor(createdAt: Date | string, id: string): string {
  const iso = createdAt instanceof Date ? createdAt.toISOString() : createdAt;
  return Buffer.from(`${iso}|${id}`, "utf8").toString("base64url");
}

export function decodeConversationCursor(raw: string | null | undefined): ConversationCursor | null {
  if (!raw) return null;
  try {
    const decoded = Buffer.from(raw, "base64url").toString("utf8");
    const sep = decoded.lastIndexOf("|");
    if (sep <= 0) return null;
    const createdAt = decoded.slice(0, sep);
    const id = decoded.slice(sep + 1);
    if (!createdAt || !id) return null;
    if (Number.isNaN(Date.parse(createdAt))) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

export function clampConversationLimit(limit: number | undefined): number {
  if (limit == null || Number.isNaN(limit)) return CONVERSATION_PAGE_DEFAULT;
  return Math.min(CONVERSATION_PAGE_MAX, Math.max(1, Math.floor(limit)));
}
