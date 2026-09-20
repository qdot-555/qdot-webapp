import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerUser } from "@/lib/auth";
import {
  rateLimit,
  rateLimitHeaders,
  type RateLimitOptions,
} from "@/lib/auth/rate-limit";
import {
  MAX_BASE64_LENGTH,
  MAX_FILES,
  acceptPayload,
  type AttachmentPayload,
} from "@/lib/help/attachments";
import { askGemini, geminiConfigured } from "@/lib/help/gemini";
import { HELP_TOPICS } from "@/lib/help/registry";
import { searchHelp } from "@/lib/help/search";
import type { HelpTopic } from "@/lib/help/types";

const ASK_RATE: RateLimitOptions = { limit: 30, windowMs: 60_000 };

/**
 * POST /api/help/ask
 *
 * The dashboard's ask box. Gemini phrases the answer from the written help
 * index; the keyword search takes over whenever Gemini is unavailable, slow or
 * out of its depth, so the box works with no key configured and never leaves
 * someone staring at an error.
 *
 * Signed in only — the model call costs money, and this is not a public proxy.
 */

const AskSchema = z.object({
  // Long enough for a real question, short enough to bound what we send on.
  question: z.string().trim().min(1).max(500),
  /**
   * Files to read while answering. Nothing is stored: they are forwarded to the
   * model with the question and then dropped when this request ends.
   */
  attachments: z
    .array(
      z.object({
        name: z.string().max(255),
        mimeType: z.string().max(100),
        data: z.string().min(1),
      })
    )
    .optional(),
});

/**
 * The most of a request this will read: the two attachments it would accept, plus
 * the question and the JSON around them, with room to spare.
 *
 * Everything else here is checked *after* the body has been parsed, which is too
 * late to be a limit — parsing is the expensive part. So the body is read in chunks
 * against this and dropped the moment it goes over.
 */
const MAX_REQUEST_BYTES = MAX_FILES * MAX_BASE64_LENGTH + 8 * 1024;

/**
 * The body as text, or null when it is bigger than the limit.
 *
 * `content-length` is not trusted for this — it is a claim by the sender, and it can
 * be absent on a chunked request. Counting what actually arrives is the only figure
 * that means anything.
 */
async function readBounded(request: NextRequest): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return "";

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_REQUEST_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const body = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    body.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

/** What the browser gets: prose, plus the real pages behind it. */
interface AskResponse {
  ok: true;
  answer: string | null;
  topics: HelpTopic[];
  source: "gemini" | "index";
  /**
   * True when a file was attached and the model did read it. The browser needs
   * to know, because the keyword index cannot read files — so an attached
   * question that falls back has to say it could not be read rather than
   * answering as if there had been no file.
   */
  readFiles?: boolean;
}

function byId(ids: string[]): HelpTopic[] {
  return ids
    .map((id) => HELP_TOPICS.find((topic) => topic.id === id))
    .filter((topic): topic is HelpTopic => !!topic)
    .slice(0, 3);
}

export async function POST(request: NextRequest) {
  const user = await getServerUser();
  if (!user?.id) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const limited = rateLimit(`help:ask:${user.id}`, ASK_RATE);
  if (!limited.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests" },
      { status: 429, headers: rateLimitHeaders(limited, ASK_RATE.limit) }
    );
  }

  const body = await readBounded(request);
  if (body === null) {
    return NextResponse.json(
      {
        ok: false,
        error: `That is more than this can read at once. The limit is ${MAX_FILES} files of up to 3 MB each.`,
      },
      { status: 413 }
    );
  }

  let question: string;
  let attachments: AttachmentPayload[];
  try {
    const parsed = AskSchema.safeParse(JSON.parse(body));
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Ask a question of up to 500 characters." },
        { status: 400 }
      );
    }
    question = parsed.data.question;
    // Checked here as well as in the browser, because this is the side that
    // forwards it to the model.
    const accepted = acceptPayload(parsed.data.attachments);
    if (!accepted) {
      return NextResponse.json(
        { ok: false, error: "That file cannot be read here." },
        { status: 400 }
      );
    }
    attachments = accepted;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request" }, { status: 400 });
  }

  if (geminiConfigured()) {
    const grounded = await askGemini(question, HELP_TOPICS, attachments);
    if (grounded) {
      const cited = byId(grounded.topicIds);
      const response: AskResponse = {
        ok: true,
        answer: grounded.answer,
        // A cited topic is the honest link. With none, fall back to whatever the
        // keyword search finds so the reply still points somewhere.
        topics: cited.length > 0 ? cited : searchHelp(question, 2),
        source: "gemini",
        readFiles: attachments.length > 0,
      };
      return NextResponse.json(response);
    }
  }

  // Gemini said it could not answer, or could not be reached. The keyword index
  // is the same set of facts, so this degrades to a plainer answer rather than
  // to nothing — and to no answer at all when the question is off-topic. A file,
  // though, nobody here can read: `readFiles` stays false and the browser says so.
  const topics = searchHelp(question);
  const response: AskResponse = {
    ok: true,
    answer: null,
    topics,
    source: "index",
    ...(attachments.length > 0 ? { readFiles: false } : {}),
  };
  return NextResponse.json(response);
}
