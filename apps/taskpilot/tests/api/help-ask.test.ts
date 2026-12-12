import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Route-level tests for POST /api/help/ask.
 *
 * The endpoint itself had no tests, so the three things it refuses — no session,
 * a body it cannot use, and a body too big to read — were only ever exercised by
 * hand. Everything the route calls out to is mocked: `getServerUser` because it
 * needs a database, and Gemini because it needs a key and the network. What is
 * left is this route's own behaviour, which is what these are for.
 */

vi.mock("@/lib/auth", () => ({ getServerUser: vi.fn() }));
vi.mock("@/lib/auth/rate-limit", () => ({
  rateLimit: vi.fn(async () => ({
    ok: true,
    remaining: 29,
    resetAt: Date.now() + 60_000,
  })),
  rateLimitHeaders: vi.fn(() => ({})),
}));
vi.mock("@/lib/help/gemini", () => ({
  geminiConfigured: vi.fn(() => false),
  askGemini: vi.fn(),
}));

import { POST } from "@/app/api/help/ask/route";
import { getServerUser } from "@/lib/auth";
import { MAX_BASE64_LENGTH, MAX_FILES } from "@/lib/help/attachments";
import { askGemini, geminiConfigured } from "@/lib/help/gemini";
import { HELP_TOPICS } from "@/lib/help/registry";
import type { NextRequest } from "next/server";

interface JsonResponseLike {
  status: number;
  json: () => Promise<unknown>;
}

/** A real PNG header, so the signature check has something valid to pass. */
const PNG = "iVBORw0KGgoAAAA";

function signedIn() {
  vi.mocked(getServerUser).mockResolvedValue({ id: "user-1" } as Awaited<
    ReturnType<typeof getServerUser>
  >);
}

/** A request whose body is the given text, delivered as one chunk. */
function makeReq(body: unknown): NextRequest {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const bytes = new TextEncoder().encode(text);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  return { body: stream, headers: new Headers() } as unknown as NextRequest;
}

/**
 * A body that keeps arriving, one chunk at a time, and reports how much of it was
 * actually pulled. That figure is the point of the test: a limit that only fires
 * after the whole thing is in memory is not a limit.
 */
function endlessReq(chunkBytes: number, chunks: number) {
  let sent = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (sent >= chunks) {
          controller.close();
          return;
        }
        sent++;
        controller.enqueue(new Uint8Array(chunkBytes));
      },
      cancel() {
        cancelled = true;
      },
    },
    // Nothing is produced until it is asked for, so `sent` counts what the route
    // read rather than what the stream buffered ahead of it.
    new CountQueuingStrategy({ highWaterMark: 0 })
  );
  return {
    request: { body: stream, headers: new Headers() } as unknown as NextRequest,
    sent: () => sent,
    cancelled: () => cancelled,
  };
}

const post = async (request: NextRequest) =>
  (await POST(request)) as unknown as JsonResponseLike;

describe("POST /api/help/ask", () => {
  beforeEach(() => {
    vi.mocked(getServerUser).mockReset();
    vi.mocked(askGemini).mockReset();
    vi.mocked(geminiConfigured).mockReset().mockReturnValue(false);
  });

  it("refuses a question from nobody, before reading the body", async () => {
    vi.mocked(getServerUser).mockResolvedValue(null);
    const getReader = vi.fn();
    const request = {
      body: { getReader },
      headers: new Headers(),
    } as unknown as NextRequest;

    const res = await post(request);

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Unauthorized" });
    // The model call costs money and this is not a public proxy: an anonymous
    // request should not get as far as having its body read.
    expect(getReader).not.toHaveBeenCalled();
    expect(askGemini).not.toHaveBeenCalled();
  });

  it("stops reading a body that goes past the limit, and says so", async () => {
    signedIn();
    // Twice what it will ever accept, arriving in 64 KB pieces.
    const chunk = 64 * 1024;
    const chunks = Math.ceil((MAX_FILES * MAX_BASE64_LENGTH * 2) / chunk);
    const { request, sent, cancelled } = endlessReq(chunk, chunks);

    const res = await post(request);

    expect(res.status).toBe(413);
    expect(sent()).toBeLessThan(chunks);
    expect(cancelled()).toBe(true);
    expect(askGemini).not.toHaveBeenCalled();
  });

  it("rejects a body that is not JSON", async () => {
    signedIn();

    const res = await post(makeReq("not json at all"));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "Invalid request" });
  });

  it("rejects an empty question and one over 500 characters", async () => {
    signedIn();

    for (const question of ["", "   ", "a".repeat(501)]) {
      const res = await post(makeReq({ question }));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        ok: false,
        error: "Ask a question of up to 500 characters.",
      });
    }
  });

  it("rejects a file whose bytes are not what its type claims", async () => {
    signedIn();

    const res = await post(
      makeReq({
        question: "what is in this file",
        attachments: [{ name: "bill.png", mimeType: "image/png", data: "aGVsbG8=" }],
      })
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      ok: false,
      error: "That file cannot be read here.",
    });
    expect(askGemini).not.toHaveBeenCalled();
  });

  it("answers from the written index when Gemini is not configured", async () => {
    signedIn();

    const res = await post(makeReq({ question: "how do I invite someone to my team" }));
    const body = (await res.json()) as {
      ok: boolean;
      answer: string | null;
      topics: { id: string; href: string }[];
      source: string;
      readFiles?: boolean;
    };

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    // No prose without a model — the topics are the answer, and they are real
    // pages from the registry rather than anything composed here.
    expect(body.answer).toBeNull();
    expect(body.source).toBe("index");
    expect(body.topics.length).toBeGreaterThan(0);
    for (const topic of body.topics) {
      expect(HELP_TOPICS.some((known) => known.id === topic.id)).toBe(true);
    }
    expect(body.readFiles).toBeUndefined();
    expect(askGemini).not.toHaveBeenCalled();
  });

  it("says nothing rather than guessing at a question the app has no answer to", async () => {
    signedIn();

    const res = await post(makeReq({ question: "what is the capital of Peru" }));
    const body = (await res.json()) as { answer: string | null; topics: unknown[] };

    expect(res.status).toBe(200);
    expect(body.answer).toBeNull();
    expect(body.topics).toEqual([]);
  });

  it("admits a file was not read when the index is the one answering", async () => {
    signedIn();

    const res = await post(
      makeReq({
        question: "how do I invite someone to my team",
        attachments: [{ name: "shot.png", mimeType: "image/png", data: PNG }],
      })
    );
    const body = (await res.json()) as { source: string; readFiles?: boolean };

    expect(res.status).toBe(200);
    expect(body.source).toBe("index");
    // The keyword index cannot read a file. Saying so is the whole point of the
    // flag: the browser tells the person their file was not looked at.
    expect(body.readFiles).toBe(false);
  });

  it("passes the file to Gemini and reports that it was read", async () => {
    signedIn();
    vi.mocked(geminiConfigured).mockReturnValue(true);
    const cited = HELP_TOPICS[0];
    vi.mocked(askGemini).mockResolvedValue({
      answer: "Team Management sends the invitation.",
      topicIds: [cited.id],
    });

    const res = await post(
      makeReq({
        question: "who can invite people",
        attachments: [{ name: "shot.png", mimeType: "image/png", data: PNG }],
      })
    );
    const body = (await res.json()) as {
      answer: string;
      topics: { id: string }[];
      source: string;
      readFiles?: boolean;
    };

    expect(res.status).toBe(200);
    expect(body.source).toBe("gemini");
    expect(body.answer).toBe("Team Management sends the invitation.");
    expect(body.topics.map((topic) => topic.id)).toEqual([cited.id]);
    expect(body.readFiles).toBe(true);

    const [, topics, attachments] = vi.mocked(askGemini).mock.calls[0];
    expect(topics).toBe(HELP_TOPICS);
    expect(attachments).toEqual([
      { name: "shot.png", mimeType: "image/png", data: PNG },
    ]);
  });

  it("finds its own links when Gemini answers without citing anything", async () => {
    signedIn();
    vi.mocked(geminiConfigured).mockReturnValue(true);
    vi.mocked(askGemini).mockResolvedValue({
      answer: "Team Management sends the invitation.",
      topicIds: [],
    });

    const res = await post(makeReq({ question: "how do I invite someone to my team" }));
    const body = (await res.json()) as { source: string; topics: { id: string }[] };

    expect(res.status).toBe(200);
    expect(body.source).toBe("gemini");
    // An answer with no link to follow is worse than a plain one, so the keyword
    // search supplies the pages instead of the reply pointing nowhere.
    expect(body.topics.length).toBeGreaterThan(0);
  });

  it("falls back to the index when Gemini cannot answer", async () => {
    signedIn();
    vi.mocked(geminiConfigured).mockReturnValue(true);
    vi.mocked(askGemini).mockResolvedValue(null);

    const res = await post(makeReq({ question: "how do I invite someone to my team" }));
    const body = (await res.json()) as { source: string; answer: string | null };

    expect(res.status).toBe(200);
    expect(body.source).toBe("index");
    expect(body.answer).toBeNull();
  });
});
