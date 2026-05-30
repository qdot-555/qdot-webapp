/**
 * Mention token format (single source of truth).
 *
 * Mentions are stored inline in plain-text fields (tasks.description,
 * comments.body) as markdown-link-like tokens:
 *
 *   @[Display Name](member:<uuid>)
 *   @[Company Name](customer:<uuid>)
 *
 * This keeps content backward compatible (still readable as text) while being
 * machine-parseable for rendering chips and driving notifications.
 */

export type MentionType = "member" | "customer";

export type MentionEntity = {
  type: MentionType;
  id: string;
  label: string;
};

export type ParsedMention = MentionEntity & {
  /** Start index of the full token within the source text. */
  start: number;
  /** End index (exclusive) of the full token within the source text. */
  end: number;
  /** The full matched token text, e.g. "@[Jane](member:uuid)". */
  raw: string;
};

const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

/**
 * Matches @[label](type:id). The label may contain any char except an
 * unescaped closing bracket. Global + multiline so callers can iterate.
 */
const MENTION_RE = new RegExp(
  `@\\[([^\\]]+)\\]\\((member|customer):(${UUID})\\)`,
  "g"
);

/** Escape characters that would break the token's [label] segment. */
function sanitizeLabel(label: string): string {
  return label.replace(/[\[\]\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Build a single mention token string from an entity. */
export function serializeMention(entity: MentionEntity): string {
  const label = sanitizeLabel(entity.label) || "Unknown";
  return `@[${label}](${entity.type}:${entity.id})`;
}

/** Parse all mention tokens from text, in order of appearance. */
export function parseMentions(text: string | null | undefined): ParsedMention[] {
  if (!text) return [];
  const out: ParsedMention[] = [];
  // Reset lastIndex since the regex is stateful (global flag).
  MENTION_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MENTION_RE.exec(text)) !== null) {
    out.push({
      type: match[2] as MentionType,
      id: match[3],
      label: match[1],
      raw: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return out;
}

/**
 * Return unique mentioned entities (deduped by type+id), keeping first label.
 */
export function uniqueMentions(text: string | null | undefined): MentionEntity[] {
  const seen = new Map<string, MentionEntity>();
  for (const m of parseMentions(text)) {
    const key = `${m.type}:${m.id}`;
    if (!seen.has(key)) {
      seen.set(key, { type: m.type, id: m.id, label: m.label });
    }
  }
  return Array.from(seen.values());
}

/**
 * Replace mention tokens with their plain "@Label" form. Useful for
 * notification previews and search indexing.
 */
export function stripMentions(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(MENTION_RE, (_full, label: string) => `@${label}`);
}
