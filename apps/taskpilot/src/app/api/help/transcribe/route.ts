import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth";
import { rateLimit, rateLimitHeaders, type RateLimitOptions } from "@/lib/auth/rate-limit";
import { speechType, transcribeSpeech, type TranscribeFailure } from "@/lib/help/transcribe";
import { geminiConfigured } from "@/lib/help/gemini-call";

/** What the person is told for each reason a clip was not turned into text. */
const SPEECH_FAILURES: Record<TranscribeFailure, string> = {
  unset: "Voice input is not set up on this server.",
  quota: "Voice input is busy right now. Try again in a minute, or type it.",
  busy: "Voice input is busy right now. Try again in a moment, or type it.",
  timeout: "Voice input took too long to answer. Try again in a moment, or type it.",
  unreadable: "Couldn't make out the recording. Try again, or type it.",
};
import { readBoundedBytes } from "@/lib/read-bounded";

const SPEECH_RATE: RateLimitOptions = { limit: 20, windowMs: 60_000 };

/**
 * A minute of speech as 16 kHz mono WAV, which the browser sends, is just under
 * 2 MB; this is that with room to spare, not a way to send the model anything.
 */
const MAX_SPEECH_BYTES = 3 * 1024 * 1024;

/**
 * POST /api/help/transcribe
 *
 * The ask box's microphone. The body is the recorded clip itself, its type in
 * `content-type`; the answer is the line to put in the box. Nothing is stored:
 * the clip is forwarded to the model and dropped when this request ends.
 *
 * Signed in only — the model call costs money, and this is not a public proxy.
 */
export async function POST(request: NextRequest) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const limited = await rateLimit(`help:transcribe:${user.id}`, SPEECH_RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many voice messages. Wait a minute and try again." },
      { status: 429, headers: rateLimitHeaders(limited, SPEECH_RATE.limit) }
    );
  }

  // Said before the recording is read: without a key there is nothing to send
  // it to, and up to 3 MB of audio would be buffered and encoded for nothing.
  if (!geminiConfigured()) {
    return NextResponse.json({ ok: false, error: "Voice input is not set up on this server." }, { status: 503 });
  }

  const mimeType = speechType(request.headers.get("content-type") ?? "");
  if (!mimeType) {
    return NextResponse.json({ ok: false, error: "That recording cannot be read here." }, { status: 415 });
  }

  // Counted as it arrives: `content-length` is the sender's claim and can be missing.
  const audio = await readBoundedBytes(request, MAX_SPEECH_BYTES);
  if (audio === null) {
    return NextResponse.json({ ok: false, error: "That recording is too long. Keep it under a minute." }, { status: 413 });
  }
  if (audio.byteLength === 0) {
    return NextResponse.json({ ok: false, error: "Nothing was recorded." }, { status: 400 });
  }

  const result = await transcribeSpeech({ mimeType, data: Buffer.from(audio).toString("base64") });
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: SPEECH_FAILURES[result.reason] }, { status: result.status });
  }
  return NextResponse.json({ ok: true, text: result.text });
}
