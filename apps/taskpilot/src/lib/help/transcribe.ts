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

import { callGemini } from "@/lib/help/gemini-call";

/** A minute of speech takes a few seconds to read; this leaves room for a slow one. */
const TIMEOUT_MS = 25_000;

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

/**
 * Why a clip was not turned into text: not set up here, out of quota, the
 * model too busy (turned away twice) or too slow, or a reply that could not be
 * read. Only the last is anything like "couldn't make it out"; the others are
 * worth trying again shortly with the same clip.
 */
export type TranscribeFailure = "unset" | "quota" | "busy" | "timeout" | "unreadable";

export type TranscribeResult = { ok: true; text: string | null } | { ok: false; status: number; reason: TranscribeFailure };

/** Sends the clip to Gemini and returns the line to put in the box. */
export async function transcribeSpeech(audio: { mimeType: string; data: string }): Promise<TranscribeResult> {
  if (!process.env.GEMINI_API_KEY) return { ok: false, status: 503, reason: "unset" };
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: SPEECH_INSTRUCTIONS }] },
    contents: [{ role: "user", parts: [{ inlineData: { mimeType: audio.mimeType, data: audio.data } }] }],
    generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA },
  });

  const reply = await callGemini(body, { timeoutMs: TIMEOUT_MS, label: "speech", onlyWhenBusy: true });
  // A reply that could not be read is the line's fault, not the speaker's: it
  // is reported as a failure, not as "nothing was heard".
  if (reply.ok) {
    return reply.json === null
      ? { ok: false, status: 502, reason: "unreadable" }
      : { ok: true, text: readTranscript(reply.json) };
  }
  // Out of quota, busy and no answer in time are said as they are; anything
  // else is the model's trouble rather than the request's.
  if (reply.status === 429) return { ok: false, status: 429, reason: "quota" };
  if (reply.status === 503) return { ok: false, status: 503, reason: "busy" };
  if (reply.status === 504) return { ok: false, status: 504, reason: "timeout" };
  return { ok: false, status: 502, reason: "unreadable" };
}
