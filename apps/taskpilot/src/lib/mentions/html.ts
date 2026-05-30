import type { MentionEntity, MentionType } from "@/lib/mentions/token";

const SPAN_RE = /<span\b([^>]*)\bdata-mention\b([^>]*)>([\s\S]*?)<\/span>/gi;
const ATTR_RE = (name: string) => new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i");
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function attr(attrs: string, name: string): string | null {
  const m = attrs.match(ATTR_RE(name));
  return m ? m[1] : null;
}

/**
 * Extract mentions from rich-text HTML by reading data-* on mention spans.
 * Deduped by type+id, keeping the first label. Mirrors token.uniqueMentions
 * for the HTML storage format.
 */
export function parseMentionsFromHtml(html: string | null | undefined): MentionEntity[] {
  if (!html) return [];
  const seen = new Map<string, MentionEntity>();
  let match: RegExpExecArray | null;
  SPAN_RE.lastIndex = 0;
  while ((match = SPAN_RE.exec(html)) !== null) {
    const attrs = `${match[1]} ${match[2]}`;
    const type = attr(attrs, "data-type");
    const id = attr(attrs, "data-id");
    if (type !== "member" && type !== "customer") continue;
    if (!id || !UUID_RE.test(id)) continue;
    const label = match[3].replace(/<[^>]+>/g, "").replace(/^@/, "").trim() || "Unknown";
    const key = `${type}:${id}`;
    if (!seen.has(key)) {
      seen.set(key, { type: type as MentionType, id, label });
    }
  }
  return Array.from(seen.values());
}
