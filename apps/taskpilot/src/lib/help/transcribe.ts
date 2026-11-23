/**
 * Speech for the dashboard ask box, written down by Gemini.
 *
 * Server-side only — `GEMINI_API_KEY` never reaches the browser.
 *
 * The browser records a short clip and this turns it into the line the person
 * would have typed. People speak in any language, and say numbers, phone
 * numbers and emails the way they are spoken ("four fifty", "ravi at example
 * dot com"), while the readers behind the box understand typed English
 * ("450", "ravi@example.com"). So the model is asked for that typed English,
 * not a word-for-word transcript. The text lands in the box, not straight in
 * the assistant: the person reads it and presses Ask, so a mishearing is seen
 * before anything is planned.
 */

/** Overridable, as for the answers: model names move faster than releases do. */
const MODEL = process.env.GEMINI_MODEL || "gemini-flash-latest";

const ENDPOINT =
  process.env.GEMINI_API_BASE_URL?.trim() ||
  "https://generativelanguage.googleapis.com/v1beta/models";

/** A minute of speech takes a few seconds to read; this leaves room for a slow one. */
const TIMEOUT_MS = 25_000;

/** One retry on the free tier's "high demand" answers, as for the answers. */
const RETRY_ON = new Set([500, 502, 503, 504]);
const RETRY_DELAY_MS = 600;

/** The recordings browsers make: Chrome and Firefox webm/ogg, Safari mp4. */
export const SPEECH_TYPES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/aac"] as const;

/** The type without its codec: "audio/webm;codecs=opus" → "audio/webm". */
export function speechType(mimeType: string): string | null {
  const base = mimeType.split(";")[0]!.trim().toLowerCase();
  return (SPEECH_TYPES as readonly string[]).includes(base) ? base : null;
}

export const SPEECH_INSTRUCTIONS = [
  "You write down a voice message for the command box of TaskPilot, a business app used in India.",
  "The speaker may use any language (English, Hindi, Kannada, Tamil, Telugu, Marathi, Bengali or another) or mix them.",
  "",
  "Write what they said as the English line they would have TYPED into the box:",
  "1. Translate to English when it is not English. Keep the meaning; do not add, explain or answer anything.",
  "2. Names of people, businesses, places and products stay as spoken, in English letters with capitals (Ravi Traders, Sri Balaji, Toor Dal).",
  "3. Numbers as digits: \"ten\" → 10, \"four fifty\" or \"four hundred fifty\" → 450, \"fifty thousand\" → 50000. \"Lakh\" stays a word: \"one and a half lakh\" → 1.5 lakh.",
  "4. \"Percent\" → %. \"Eighteen percent GST\" → 18% GST.",
  "5. A phone number as its digits with no spaces: 9876543210.",
  "6. An email written normally: \"ravi at example dot com\" → ravi@example.com.",
  "7. A comma between items, and a comma after the customer and their details before the first item.",
  "8. If there is no speech, or nothing that can be understood, set text to null.",
  "",
  "Example. Spoken: \"create invoice for Ravi Traders phone nine eight seven six five four three two one zero email ravi at example dot com ten cement at four fifty eighteen percent GST\"",
  "Written: create invoice for Ravi Traders phone 9876543210 email ravi@example.com, 10 cement at 450, 18% GST",
].join("\n");

const RESPONSE_SCHEMA = {
  type: "object",
  properties: { text: { type: "string", nullable: true } },
  required: ["text"],
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The written line from the model's reply, or null when it heard nothing usable. */
export function readTranscript(reply: unknown): string | null {
  const parts = (reply as { candidates?: { content?: { parts?: { text?: string }[] } }[] })?.candidates?.[0]?.content?.parts;
  const raw = parts?.map((p) => p.text ?? "").join("").trim();
  if (!raw) return null;
  let text: unknown;
  try {
    text = (JSON.parse(raw) as { text?: unknown }).text;
  } catch {
    return null;
  }
  if (typeof text !== "string") return null;
  // One line, as the box holds it, and no longer than the box takes.
  const line = text.replace(/\s+/g, " ").trim().slice(0, 500);
  return line || null;
}

export type TranscribeResult = { ok: true; text: string | null } | { ok: false; status: number };

/** Sends the clip to Gemini and returns the line to put in the box. */
export async function transcribeSpeech(audio: { mimeType: string; data: string }): Promise<TranscribeResult> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { ok: false, status: 503 };
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: SPEECH_INSTRUCTIONS }] },
    contents: [{ role: "user", parts: [{ inlineData: { mimeType: audio.mimeType, data: audio.data } }] }],
    generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA },
  });

  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response;
    try {
      response = await fetch(`${ENDPOINT}/${MODEL}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return { ok: false, status: 504 };
    }
    if (response.ok) return { ok: true, text: readTranscript(await response.json().catch(() => null)) };
    if (attempt === 0 && RETRY_ON.has(response.status)) {
      await wait(RETRY_DELAY_MS);
      continue;
    }
    return { ok: false, status: response.status === 429 ? 429 : 502 };
  }
  return { ok: false, status: 502 };
}
