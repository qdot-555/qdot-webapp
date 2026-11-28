import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readTranscript, speechType, transcribeSpeech, SPEECH_INSTRUCTIONS } from "@/lib/help/transcribe";

const reply = (text: string) => ({ candidates: [{ content: { parts: [{ text }] } }] });

describe("speech type", () => {
  it("takes what browsers record and drops the codec", () => {
    expect(speechType("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(speechType("audio/mp4")).toBe("audio/mp4");
    expect(speechType("AUDIO/OGG; codecs=opus")).toBe("audio/ogg");
  });
  it("refuses anything that is not a recording", () => {
    for (const t of ["", "application/json", "text/plain", "video/webm", "image/png"]) expect(speechType(t), t).toBeNull();
  });
});

describe("reading the model's reply", () => {
  it("returns the written line on one line", () => {
    expect(readTranscript(reply(JSON.stringify({ text: "create invoice for Ravi Traders,\n 10 cement at 450" })))).toBe(
      "create invoice for Ravi Traders, 10 cement at 450"
    );
  });
  it("is null when nothing was heard or the reply is not JSON", () => {
    expect(readTranscript(reply('{"text":null}'))).toBeNull();
    expect(readTranscript(reply('{"text":"   "}'))).toBeNull();
    expect(readTranscript(reply("not json"))).toBeNull();
    expect(readTranscript(null)).toBeNull();
    expect(readTranscript({ candidates: [] })).toBeNull();
  });
  it("keeps the line within the box's 500 characters", () => {
    expect(readTranscript(reply(JSON.stringify({ text: "a".repeat(800) })))!.length).toBe(500);
  });
});

describe("asking Gemini", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends the clip with the instructions and returns the line", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(reply('{"text":"who owes me"}')), { status: 200 }));
    const result = await transcribeSpeech({ mimeType: "audio/webm", data: "AAAA" });
    expect(result).toEqual({ ok: true, text: "who owes me" });
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent.contents[0].parts[0].inlineData).toEqual({ mimeType: "audio/webm", data: "AAAA" });
    expect(sent.systemInstruction.parts[0].text).toBe(SPEECH_INSTRUCTIONS);
    expect(fetchMock.mock.calls[0][1].headers["x-goog-api-key"]).toBe("test-key");
  });

  it("retries once when the model is busy", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(reply('{"text":"this month sales"}')), { status: 200 }));
    expect(await transcribeSpeech({ mimeType: "audio/webm", data: "AAAA" })).toEqual({ ok: true, text: "this month sales" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not send the clip again after a timeout or a server error", async () => {
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    expect(await transcribeSpeech({ mimeType: "audio/wav", data: "AAAA" })).toEqual({ ok: false, status: 504, reason: "timeout" });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset().mockResolvedValue(new Response("oops", { status: 500 }));
    expect(await transcribeSpeech({ mimeType: "audio/wav", data: "AAAA" })).toEqual({ ok: false, status: 502, reason: "unreadable" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry a spent quota, and says so", async () => {
    fetchMock.mockResolvedValue(new Response("quota", { status: 429 }));
    expect(await transcribeSpeech({ mimeType: "audio/webm", data: "AAAA" })).toEqual({ ok: false, status: 429, reason: "quota" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("is not set up without a key, and calls nothing", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(await transcribeSpeech({ mimeType: "audio/webm", data: "AAAA" })).toEqual({ ok: false, status: 503, reason: "unset" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says the model was busy, not that the clip was unclear, when it is turned away twice", async () => {
    fetchMock.mockResolvedValue(new Response("busy", { status: 503 }));
    expect(await transcribeSpeech({ mimeType: "audio/webm", data: "AAAA" })).toEqual({ ok: false, status: 503, reason: "busy" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("asks for typed English with digits, phone, email and commas", () => {
    for (const rule of ["Translate to English", "Numbers as digits", "9876543210", "ravi@example.com", "comma between items"]) {
      expect(SPEECH_INSTRUCTIONS).toContain(rule);
    }
  });
});

describe("the recording as WAV", () => {
  it("writes a 16 kHz mono 16-bit header and clamps the samples", async () => {
    const { encodeWav } = await import("@/lib/help/wav");
    const view = new DataView(encodeWav(new Float32Array([0, 1, -1, 2])));
    const text = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));
    expect([text(0), text(8), text(12), text(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint32(40, true)).toBe(8);
    expect([0, 1, 2, 3].map((i) => view.getInt16(44 + i * 2, true))).toEqual([0, 32767, -32768, 32767]);
  });
});
