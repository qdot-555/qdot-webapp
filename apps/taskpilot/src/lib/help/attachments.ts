/**
 * Files attached to a question in the ask box.
 *
 * What actually happens to one: it is read into base64 in the browser, posted to
 * `/api/help/ask` with the question, and passed to Gemini as part of the same
 * request so the answer can take it into account. Then it is gone. It is not
 * uploaded to storage, not written to the database, and not kept on the server —
 * so this is a way to *ask about* a document, not a way to file one. Task files
 * and customer folders are the places that keep a document, and the answer says
 * so when that is what somebody wanted.
 *
 * The limits below are deliberately small. Everything sent has to fit in one
 * request to the model, and a screenshot or a one-page bill is what people
 * actually attach to a question.
 */

export interface Attachment {
  /** Local id, so a chip can be removed without matching on the name. */
  id: string;
  name: string;
  /** Raw bytes, for showing the size and for checking it against the limit. */
  size: number;
  mimeType: string;
  /** base64, with no `data:` prefix — the shape the model wants. */
  data: string;
}

/** What the attachment travels as, once the local bookkeeping is stripped off. */
export interface AttachmentPayload {
  name: string;
  mimeType: string;
  data: string;
}

/**
 * What the model can actually read. Anything else would be attached, sent, and
 * quietly ignored, which is worse than being told no.
 */
export const ACCEPTED_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/csv",
] as const;

/** For the file picker, so the wrong sort of file is hard to choose in the first place. */
export const ACCEPT_ATTRIBUTE = ACCEPTED_TYPES.join(",");

export const MAX_FILES = 2;
export const MAX_BYTES = 3 * 1024 * 1024;

/** base64 is a third bigger than the bytes it carries, plus padding. */
export const MAX_BASE64_LENGTH = Math.ceil((MAX_BYTES * 4) / 3) + 8;

const TYPE_NAMES = "PNG, JPEG, WebP, PDF, plain text or CSV";

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Why this file cannot be attached, or null when it can.
 *
 * `already` is how many are attached, because the limit is on the question and
 * not on the file.
 */
export function attachmentProblem(
  file: { name: string; type: string; size: number },
  already: number
): string | null {
  if (already >= MAX_FILES) {
    return `${MAX_FILES} files at a time is the limit. Remove one first.`;
  }
  if (!ACCEPTED_TYPES.includes(file.type as (typeof ACCEPTED_TYPES)[number])) {
    return `I can only read ${TYPE_NAMES}, so I cannot read “${file.name}”.`;
  }
  if (file.size > MAX_BYTES) {
    return `“${file.name}” is ${formatSize(file.size)}. The limit is ${formatSize(
      MAX_BYTES
    )} per file.`;
  }
  if (file.size === 0) return `“${file.name}” is empty.`;
  return null;
}

/** A local id for one attachment. Never leaves the browser. */
function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
}

/**
 * Reads a chosen file into the shape the request needs.
 *
 * Rejects rather than resolving with something half-read, so a file that cannot
 * be read is reported as such instead of being sent as an empty attachment.
 */
export function readAttachment(file: File): Promise<Attachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      // "data:image/png;base64,AAAA…" — everything after the comma is the payload.
      const data = result.slice(result.indexOf(",") + 1);
      if (!data) {
        reject(new Error(`Could not read ${file.name}`));
        return;
      }
      resolve({
        // Unique per attachment, not per name-and-timestamp: attaching the same
        // file twice in the same millisecond used to produce two chips with one id,
        // and removing either removed the first.
        id: newId(),
        name: file.name,
        size: file.size,
        mimeType: file.type,
        data,
      });
    };
    reader.readAsDataURL(file);
  });
}

/**
 * How to show a file back to the person who picked it.
 *
 * Every accepted type has an honest preview, which is why there is no "none":
 * an image is drawn, a PDF is framed, and text and CSV are printed as text. A
 * chip that could not open would leave somebody guessing whether they attached
 * the right file.
 */
export type PreviewKind = "image" | "pdf" | "text";

export function previewKind(mimeType: string): PreviewKind {
  if (mimeType.startsWith("image/")) return "image";
  return mimeType === "application/pdf" ? "pdf" : "text";
}

/**
 * The file as a URL the browser can render.
 *
 * A data URL rather than an object URL: the bytes are already in hand as base64,
 * and there is no handle to leak if the dialog is closed without cleaning up.
 */
export function toDataUrl(file: Pick<Attachment, "mimeType" | "data">): string {
  return `data:${file.mimeType};base64,${file.data}`;
}

/** Enough of a spreadsheet or a log to recognise it, without freezing the page. */
export const PREVIEW_TEXT_LIMIT = 20_000;

export interface DecodedText {
  text: string;
  /** True when the file goes on past what is shown. */
  truncated: boolean;
}

/**
 * base64 back to readable text.
 *
 * Decoded as UTF-8 rather than byte by byte, so a rupee sign or a name in
 * Kannada reads as itself instead of as mojibake.
 */
export function decodeText(data: string): DecodedText | null {
  try {
    const binary = atob(data);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const whole = new TextDecoder().decode(bytes);
    return {
      text: whole.slice(0, PREVIEW_TEXT_LIMIT),
      truncated: whole.length > PREVIEW_TEXT_LIMIT,
    };
  } catch {
    // Not decodable as text after all — the dialog says so rather than printing
    // rubbish.
    return null;
  }
}

/** Local bookkeeping off, so only what the model needs crosses the wire. */
export function toPayload(attachments: Attachment[]): AttachmentPayload[] {
  return attachments.map(({ name, mimeType, data }) => ({ name, mimeType, data }));
}

/** Only the base64 alphabet, and a length that could actually have come from bytes. */
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * What the first few bytes say the file is, for the types that announce themselves.
 *
 * `mimeType` arrives as a claim — the browser guessed it from the extension, and a
 * request that did not come from the browser can say anything. Text and CSV have no
 * signature, so they are taken at their word; the rest are checked, because "this
 * PNG is really a PNG" is cheap to know and the alternative is forwarding whatever
 * arrived to the model under a label that does not fit it.
 */
const SIGNATURES: Record<string, string[]> = {
  // base64 encodes 3 bytes per 4 characters, so a prefix check on the encoded
  // string is exact as long as it lands on that boundary.
  "image/png": ["iVBORw0KGgo"],
  "image/jpeg": ["/9j/"],
  // "RIFF....WEBP" — the size in between is why only the first word is checked.
  "image/webp": ["UklGR"],
  "application/pdf": ["JVBERi0"],
};

function signatureFits(file: AttachmentPayload): boolean {
  const expected = SIGNATURES[file.mimeType];
  if (!expected) return true;
  return expected.some((prefix) => file.data.startsWith(prefix));
}

/**
 * The same checks again, on the server, against what arrived rather than against
 * what the picker offered. Returns the attachments to use, or null to refuse the
 * request outright.
 */
export function acceptPayload(
  attachments: AttachmentPayload[] | undefined
): AttachmentPayload[] | null {
  if (!attachments || attachments.length === 0) return [];
  if (attachments.length > MAX_FILES) return null;

  // The size of the request as a whole is bounded before it is parsed, in the route
  // — by the time this runs, the bytes have already been read. What is left to check
  // here is each file on its own.
  for (const file of attachments) {
    if (!ACCEPTED_TYPES.includes(file.mimeType as (typeof ACCEPTED_TYPES)[number])) {
      return null;
    }
    if (!file.data || file.data.length > MAX_BASE64_LENGTH) return null;
    if (!BASE64.test(file.data)) return null;
    if (!signatureFits(file)) return null;
  }
  return attachments;
}
