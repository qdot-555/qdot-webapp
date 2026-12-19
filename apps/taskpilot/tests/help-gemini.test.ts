import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askGemini, geminiConfigured } from "@/lib/help/gemini";
import { HELP_TOPICS } from "@/lib/help/registry";
import type { HelpTopic } from "@/lib/help/types";

const TOPICS: HelpTopic[] = [
  {
    id: "team",
    question: "How do I invite someone to my team?",
    answer: "Team Management sends the invitation.",
    href: "/settings/team",
    keywords: ["invite"],
  },
  {
    id: "wip-dsc",
    question: "Can I use DSC yet?",
    answer: "Not yet. DSC is where you will keep certificates.",
    href: "/settings/dsc",
    keywords: ["dsc"],
    status: "coming-soon",
  },
];

/** One Gemini reply, as the API shapes it. */
function respond(payload: unknown, status = 200) {
  const fetchMock = vi.fn(
    async () =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { "content-type": "application/json" },
      })
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The model's structured answer, wrapped the way generateContent returns it. */
function candidate(json: unknown) {
  return {
    candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }],
  };
}

describe("askGemini", () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
  });

  afterEach(() => {
    delete process.env.GEMINI_API_KEY;
    vi.unstubAllGlobals();
  });

  it("does nothing at all without a key", async () => {
    delete process.env.GEMINI_API_KEY;
    const fetchMock = respond({});

    expect(geminiConfigured()).toBe(false);
    expect(await askGemini("how do i invite someone", TOPICS)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("hands the model the facts and the question, and nothing else to go on", async () => {
    const fetchMock = respond(
      candidate({ answer: "Use Team Management.", topicIds: ["team"] })
    );

    await askGemini("how do i invite someone", TOPICS);

    const body = JSON.parse(String(vi.mocked(fetchMock).mock.calls[0][1]?.body));
    const system = body.systemInstruction.parts[0].text;
    // Every fact is in the prompt, along with the rule that keeps the model to
    // them and the one that stops it writing its own URLs.
    expect(system).toContain("Team Management sends the invitation.");
    expect(system).toContain("id: team");
    expect(system).toContain("NOT BUILT YET");
    expect(system).toContain("Use ONLY the facts below");
    expect(system).toContain("Never invent a URL");
    expect(body.contents[0].parts[0].text).toBe("how do i invite someone");
    // Nothing to be creative with, and the same question answered twice the
    // same way.
    expect(body.generationConfig.temperature).toBe(0);
  });

  it("keeps the key out of the query string", async () => {
    const fetchMock = respond(
      candidate({ answer: "Use Team Management.", topicIds: ["team"] })
    );

    await askGemini("how do i invite someone", TOPICS);

    const [url, init] = vi.mocked(fetchMock).mock.calls[0];
    expect(String(url)).not.toContain("test-key");
    expect(
      (init?.headers as Record<string, string>)["x-goog-api-key"]
    ).toBe("test-key");
  });

  it("returns the answer with the topics it leaned on", async () => {
    respond(candidate({ answer: "Use Team Management.", topicIds: ["team"] }));

    expect(await askGemini("how do i invite someone", TOPICS)).toEqual({
      answer: "Use Team Management.",
      topicIds: ["team"],
    });
  });

  it("drops a topic id the model made up", async () => {
    // The links on screen come from these ids, so an invented one has to die
    // here rather than become a link to a page that does not exist.
    respond(
      candidate({ answer: "Use Team Management.", topicIds: ["team", "gantt-charts"] })
    );

    const result = await askGemini("how do i invite someone", TOPICS);
    expect(result?.topicIds).toEqual(["team"]);
  });

  it("reports no answer when the model says it has none", async () => {
    respond(candidate({ answer: null, topicIds: [] }));
    expect(await askGemini("what is the weather", TOPICS)).toBeNull();

    respond(candidate({ answer: "   ", topicIds: [] }));
    expect(await askGemini("what is the weather", TOPICS)).toBeNull();

    // Belt and braces: the word "null" as a string is not an answer either.
    respond(candidate({ answer: "null", topicIds: [] }));
    expect(await askGemini("what is the weather", TOPICS)).toBeNull();
  });

  it("gives up quietly when the API refuses or replies with nonsense", async () => {
    respond({ error: { message: "quota" } }, 429);
    expect(await askGemini("how do i invite someone", TOPICS)).toBeNull();

    respond({ candidates: [{ content: { parts: [{ text: "not json" }] } }] });
    expect(await askGemini("how do i invite someone", TOPICS)).toBeNull();

    respond({ candidates: [] });
    expect(await askGemini("how do i invite someone", TOPICS)).toBeNull();
  });

  it("tries again when the model is briefly overloaded", async () => {
    // 503 "experiencing high demand" is common on the free tier, and the same
    // question answers a moment later. Without the retry the box falls back to
    // the written entry about half the time.
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: 503 } }), { status: 503 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(
            candidate({ answer: "Use Team Management.", topicIds: ["team"] })
          ),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    expect(await askGemini("how do i invite someone", TOPICS)).toEqual({
      answer: "Use Team Management.",
      topicIds: ["team"],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops after one retry rather than keeping anyone waiting", async () => {
    const fetchMock = respond({ error: { code: 503 } }, 503);
    expect(await askGemini("how do i invite someone", TOPICS)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry a request the API has refused outright", async () => {
    // A bad key or a malformed request will fail the same way twice.
    const fetchMock = respond({ error: { code: 400 } }, 400);
    expect(await askGemini("how do i invite someone", TOPICS)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry once the quota is spent", async () => {
    // 429 means there is nothing left to spend, so a second call would fail the
    // same way and only delay the written answer.
    const fetchMock = respond({ error: { code: 429 } }, 429);
    expect(await askGemini("how do i invite someone", TOPICS)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up quietly when the request itself fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      })
    );
    expect(await askGemini("how do i invite someone", TOPICS)).toBeNull();
  });

  it("sends an attached file after the question, and adds the rules for reading it", async () => {
    const fetchMock = respond(
      candidate({ answer: "That bill is for ₹1,200.", topicIds: [] })
    );

    await askGemini("what is this", TOPICS, [
      { name: "bill.png", mimeType: "image/png", data: "AAAA" },
    ]);

    const body = JSON.parse(String(vi.mocked(fetchMock).mock.calls[0][1]?.body));
    // The question first, so it is what frames the file.
    expect(body.contents[0].parts[0].text).toBe("what is this");
    expect(body.contents[0].parts[1]).toEqual({
      inlineData: { mimeType: "image/png", data: "AAAA" },
    });

    const system: string = body.systemInstruction.parts[0].text;
    // It may describe what it can see, but the app is still only what the facts
    // say — and it must never claim the file was kept.
    expect(system).toContain("A file is attached");
    expect(system).toContain("Anything you say about the APP still has to come from the facts");
    expect(system).toContain("Never tell anyone their file has been stored");
  });

  it("leaves the file rules out when there is no file", async () => {
    const fetchMock = respond(candidate({ answer: "Use Team Management.", topicIds: [] }));
    await askGemini("how do i invite someone", TOPICS);

    const body = JSON.parse(String(vi.mocked(fetchMock).mock.calls[0][1]?.body));
    expect(body.systemInstruction.parts[0].text).not.toContain("A file is attached");
    expect(body.contents[0].parts).toHaveLength(1);
  });

  it("can carry the whole help index as facts", async () => {
    // The real call sends every topic, so the model does the finding. If the
    // index grows past what one prompt should carry, this is where to notice.
    const fetchMock = respond(candidate({ answer: "Yes.", topicIds: [] }));
    await askGemini("anything", HELP_TOPICS);

    const body = JSON.parse(String(vi.mocked(fetchMock).mock.calls[0][1]?.body));
    const system: string = body.systemInstruction.parts[0].text;
    for (const topic of HELP_TOPICS) {
      expect(system, topic.id).toContain(`id: ${topic.id}`);
    }
    // Billing's topics took the index past 20k, and GST returns past 32k
    // (about 8k tokens); still small for the model.
    expect(system.length).toBeLessThan(40_000);
  });
});
