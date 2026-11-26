/**
 * One request to Gemini, as every help feature makes it: the answers
 * (`gemini.ts`) and the voice input (`transcribe.ts`).
 *
 * Server-side only — `GEMINI_API_KEY` never reaches the browser.
 */

/** Overridable, because model names move faster than releases do. */
const MODEL = process.env.GEMINI_MODEL || "gemini-flash-latest";

/**
 * Where the model lives. In env beside the key and the model name, so the API
 * version can move — `v1beta` is not a promise — or the calls can be pointed at
 * a regional host or an internal proxy without a code change. Read on the server
 * only, like the key.
 */
const ENDPOINT =
  process.env.GEMINI_API_BASE_URL?.trim() ||
  "https://generativelanguage.googleapis.com/v1beta/models";

/**
 * The free tier answers 503 "experiencing high demand" fairly often — around
 * half the calls during one testing run, on questions it answered perfectly a
 * moment later. One retry turns most of those into an answer; a second would
 * only make the person wait longer than it is worth.
 *
 * A 429 is deliberately not retried: the quota is spent, so a second request
 * would fail the same way and only delay the fallback.
 */
const RETRY_ON = new Set([500, 502, 503, 504]);
const RETRY_DELAY_MS = 600;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function geminiConfigured(): boolean {
  return !!process.env.GEMINI_API_KEY;
}

/**
 * The model's reply as JSON, or the status that went wrong: 503 with no key,
 * 504 when it could not be reached in time, otherwise the HTTP status.
 */
export type GeminiReply = { ok: true; json: unknown } | { ok: false; status: number };

/**
 * Sends a `generateContent` request, with one retry on a busy server, a timeout
 * or a dropped connection. `label` names the feature in the server log; only the
 * status is logged, because the body can echo the request.
 */
export async function callGemini(
  body: string,
  {
    timeoutMs,
    label,
    onlyWhenBusy = false,
  }: {
    timeoutMs: number;
    label: string;
    /**
     * Retries only a 503 "busy", which the model turned away unread. A timeout,
     * another 5xx or an unreadable reply may have been read — and billed — so
     * it is not sent again. For a clip of audio, where a second upload costs
     * more than asking the person to say it again; a short text question is
     * cheap enough to retry on any of them.
     */
    onlyWhenBusy?: boolean;
  }
): Promise<GeminiReply> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { ok: false, status: 503 };

  let failed: { ok: false; status: number } = { ok: false, status: 504 };
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0 && onlyWhenBusy && failed.status !== 503) break;
    if (attempt > 0) await wait(RETRY_DELAY_MS);
    try {
      const response = await fetch(`${ENDPOINT}/${MODEL}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
      // A reply cut off on its way (a proxy dropping the connection) does not
      // parse; it is treated like a dropped connection and, if allowed, tried
      // again.
      if (response.ok) {
        if (onlyWhenBusy) return { ok: true, json: await response.json().catch(() => null) };
        return { ok: true, json: await response.json() };
      }
      console.error(`Gemini ${label} request failed: ${response.status}`);
      failed = { ok: false, status: response.status };
      if (!RETRY_ON.has(response.status)) return failed;
    } catch (error) {
      // A timeout or a dropped connection is worth one more go, as a 503 is.
      console.error(`Gemini ${label} request errored:`, error instanceof Error ? error.message : "unknown");
      failed = { ok: false, status: 504 };
    }
  }
  return failed;
}
