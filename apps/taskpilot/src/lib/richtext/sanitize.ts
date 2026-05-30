import sanitizeHtml from "sanitize-html";
import { richTextToPlain } from "@/lib/richtext/serialize";
import { RICHTEXT_MAX_HTML } from "@/lib/richtext/feature";

/**
 * Server-side sanitizer for rich text (task descriptions / comments).
 *
 * Only an explicit allowlist of formatting tags survives. Mentions are kept as
 * `<span data-mention data-type="member|customer" data-id="<uuid>">@Label</span>`.
 * Everything else (scripts, event handlers, styles, unknown tags/attrs, unsafe
 * URLs) is stripped. Never trust client HTML; always run this before persisting.
 */
const ALLOWED_MENTION_TYPES = new Set(["member", "customer"]);
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "p",
    "br",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "s",
    "strike",
    "a",
    "ul",
    "ol",
    "li",
    "h1",
    "h2",
    "h3",
    "blockquote",
    "code",
    "pre",
    "span",
  ],
  allowedAttributes: {
    a: ["href", "target", "rel"],
    span: ["data-mention", "data-type", "data-id"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { a: ["http", "https", "mailto"] },
  disallowedTagsMode: "discard",
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        target: "_blank",
        rel: "noopener noreferrer",
      },
    }),
    span: (tagName, attribs) => {
      // Keep only valid mention spans' data-* attributes; otherwise drop them
      // (the span itself and its text are preserved).
      if ("data-mention" in attribs) {
        const type = attribs["data-type"];
        const id = attribs["data-id"];
        if (ALLOWED_MENTION_TYPES.has(type) && UUID_RE.test(id ?? "")) {
          return { tagName, attribs };
        }
      }
      return { tagName, attribs: {} };
    },
  },
};

export function sanitizeRichHtml(html: string | null | undefined): string {
  if (!html) return "";
  return sanitizeHtml(html, OPTIONS);
}

export type PreparedRichText =
  | { ok: true; html: string; plainLength: number }
  | { ok: false; error: string };

/**
 * Sanitize incoming rich text and validate it against plain-text length bounds.
 * Returns the sanitized HTML (or "" when the content is effectively empty) plus
 * the visible plain-text length. Used by API routes before persisting.
 */
export function prepareRichText(
  raw: string | null | undefined,
  opts: { maxPlain: number; required: boolean }
): PreparedRichText {
  const input = raw ?? "";
  if (input.length > RICHTEXT_MAX_HTML) {
    return { ok: false, error: "Content is too large" };
  }
  const html = sanitizeRichHtml(input);
  const plain = richTextToPlain(html).trim();
  const plainLength = plain.length;

  if (plainLength === 0) {
    if (opts.required) return { ok: false, error: "Content is required" };
    return { ok: true, html: "", plainLength: 0 };
  }
  if (plainLength > opts.maxPlain) {
    return { ok: false, error: `Content exceeds ${opts.maxPlain} characters` };
  }
  return { ok: true, html, plainLength };
}
