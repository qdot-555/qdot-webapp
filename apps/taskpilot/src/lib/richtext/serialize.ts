import { parseMentions, type MentionType } from "@/lib/mentions/token";

/**
 * Rich-text (HTML) <-> plain-text helpers. These are DOM-free (regex based) so
 * they run identically on the server, the client, and in tests.
 */

const HTML_HINT_RE = /<(p|br|span|ul|ol|li|h[1-3]|strong|em|b|i|u|s|a|blockquote|pre|code)\b/i;

/** Heuristic: does this stored value look like rich-text HTML (vs legacy plain text)? */
export function isLikelyHtml(value: string | null | undefined): boolean {
  if (!value) return false;
  return HTML_HINT_RE.test(value);
}

const NAMED_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
};

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&[a-zA-Z#0-9]+;/g, (m) => NAMED_ENTITIES[m] ?? m);
}

/**
 * Convert stored content to plain text for search, previews, length checks and
 * history snippets. Handles both rich-text HTML (mention spans -> "@Label",
 * block tags -> newlines) and legacy token text (`@[Label](type:id)` -> "@Label").
 */
export function richTextToPlain(value: string | null | undefined): string {
  if (!value) return "";

  if (!isLikelyHtml(value)) {
    // Legacy plain text possibly containing mention tokens.
    return value.replace(/@\[([^\]]+)\]\((?:member|customer):[^)]+\)/g, (_m, label) => `@${label}`);
  }

  let out = value;
  // Mention spans -> @Label (capture inner text, drop leading @ to avoid @@).
  out = out.replace(
    /<span\b[^>]*\bdata-mention\b[^>]*>([\s\S]*?)<\/span>/gi,
    (_m, inner: string) => {
      const label = inner.replace(/<[^>]+>/g, "").replace(/^@/, "");
      return `@${decodeEntities(label).trim()}`;
    }
  );
  // Block boundaries -> newlines.
  out = out.replace(/<\/(p|li|h[1-3]|blockquote|pre)>/gi, "\n");
  out = out.replace(/<br\s*\/?>/gi, "\n");
  // Strip remaining tags.
  out = out.replace(/<[^>]+>/g, "");
  out = decodeEntities(out);
  // Collapse excess blank lines / trailing whitespace.
  out = out.replace(/\n{3,}/g, "\n\n").replace(/[ \t]+\n/g, "\n").trim();
  return out;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function mentionSpanHtml(type: MentionType, id: string, label: string): string {
  return `<span data-mention data-type="${type}" data-id="${id}">@${escapeHtml(label)}</span>`;
}

/**
 * Convert legacy plain text (optionally containing `@[Label](type:id)` tokens)
 * into editor-ready HTML so existing content loads as paragraphs with chips.
 */
export function legacyToHtml(text: string | null | undefined): string {
  if (!text) return "";
  if (isLikelyHtml(text)) return text;

  const paragraphs = text.split(/\n{2,}/);
  return paragraphs
    .map((para) => {
      const lines = para.split(/\n/).map((line) => {
        const mentions = parseMentions(line);
        if (mentions.length === 0) return escapeHtml(line);
        let result = "";
        let cursor = 0;
        for (const m of mentions) {
          result += escapeHtml(line.slice(cursor, m.start));
          result += mentionSpanHtml(m.type, m.id, m.label);
          cursor = m.end;
        }
        result += escapeHtml(line.slice(cursor));
        return result;
      });
      return `<p>${lines.join("<br>")}</p>`;
    })
    .join("");
}
