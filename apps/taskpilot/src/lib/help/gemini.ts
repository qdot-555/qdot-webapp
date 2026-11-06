/**
 * The dashboard assistant's answers, phrased by Gemini.
 *
 * Server-side only — `GEMINI_API_KEY` never reaches the browser.
 *
 * The model is not asked what TaskPilot does. It is handed the written help
 * index as the only facts it may use, told to reply `null` when those facts do
 * not cover the question, and asked to name the topics it leaned on. The links
 * shown to the person asking are then looked up from those ids, so a URL on
 * screen is always one this app really serves — the model writes the sentences
 * and nothing else.
 *
 * That constraint is the whole reason this is safe to put on the home page. A
 * question about a feature nobody built comes back as "I don't have an answer
 * for that" rather than a confident paragraph describing a button that does not
 * exist.
 */

import type { AttachmentPayload } from "@/lib/help/attachments";
import type { HelpTopic } from "@/lib/help/types";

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
 * Long enough for a slow answer — a good one has taken nine seconds — and short
 * enough that nobody stares at a spinner while the index sits right there.
 */
const TIMEOUT_MS = 12_000;

/**
 * A file has to be uploaded and then read before a word comes back, so an
 * attached question gets longer — the person can see they attached something and
 * expects it to take a moment.
 */
const FILE_TIMEOUT_MS = 30_000;

/**
 * The free tier answers 503 "experiencing high demand" fairly often — around
 * half the calls during one testing run, on questions it answered perfectly a
 * moment later. One retry turns most of those into an answer; a second would
 * only make the person wait longer than the keyword fallback is worth.
 *
 * A 429 is deliberately not retried: the quota is spent, so a second request
 * would fail the same way and only delay the fallback.
 */
const RETRY_ON = new Set([500, 502, 503, 504]);
const RETRY_DELAY_MS = 600;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface GroundedAnswer {
  /** The prose to show. Never empty. */
  answer: string;
  /** Ids of the topics it drew on, in the order it used them. */
  topicIds: string[];
}

export function geminiConfigured(): boolean {
  return !!process.env.GEMINI_API_KEY;
}

/** The help index as flat facts, one topic per block. */
function facts(topics: HelpTopic[]): string {
  return topics
    .map((topic) => {
      const lines = [`id: ${topic.id}`, `about: ${topic.question}`, `fact: ${topic.answer}`];
      if (topic.href) lines.push(`page: ${topic.href}`);
      if (topic.status === "coming-soon") {
        lines.push("note: this module is NOT BUILT YET — say so plainly");
      }
      return lines.join("\n");
    })
    .join("\n\n");
}

function instructions(topics: HelpTopic[], withFiles: boolean): string {
  return [
    "You are the help assistant inside TaskPilot, a work-management app used by Indian businesses.",
    "You answer a colleague's question about how to use the app.",
    "",
    "Rules, in order of importance:",
    "1. Use ONLY the facts below. They are the complete list of what this app does.",
    "2. If the facts do not answer the question, set answer to null. Do not improvise, do not offer a general-purpose answer, and never describe a screen, button or setting that is not in the facts.",
    "3. Never invent a URL. Name the ids you used in topicIds and the app adds the links itself.",
    "4. Two or three short sentences at most. Plain English, no marketing, no bullet lists, no markdown. Answer only what was asked; leave out facts about other things.",
    "5. Say the app's own words for things (Boards, Team Management, Catalogue) so the reader can find them on screen.",
    "6. If a fact says a module is NOT BUILT YET, say that outright rather than explaining how to use it.",
    // Only when there is something to read. Read what is in front of you is a
    // different job from describe this app, and the app rules still win: a bill
    // may be described in detail, but not the screen somebody imagines filing it
    // on.
    ...(withFiles
      ? [
          "7. A file is attached. You may read it and say what is in it — that is a fact you can see, not an invention.",
          "8. Anything you say about the APP still has to come from the facts below. If the file is about something this app does not do, say the app does not do it.",
          "9. The file is not saved anywhere by answering this question. Never tell anyone their file has been stored, filed or uploaded.",
        ]
      : []),
    "",
    "FACTS:",
    "",
    facts(topics),
  ].join("\n");
}

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    answer: {
      type: "string",
      nullable: true,
      description: "The reply, or null when the facts do not answer the question.",
    },
    topicIds: {
      type: "array",
      items: { type: "string" },
      description: "Ids of the facts used, most relevant first.",
    },
  },
  required: ["answer", "topicIds"],
} as const;

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

/**
 * Asks Gemini to answer from `topics`.
 *
 * Returns null for every unhappy path there is — no key, a refusal, an HTTP
 * error, a timeout, unparseable JSON — because the caller has a keyword search
 * to fall back on and a wrong answer is worse than a slower one.
 */
export async function askGemini(
  question: string,
  topics: HelpTopic[],
  attachments: AttachmentPayload[] = []
): Promise<GroundedAnswer | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;

  const body = JSON.stringify({
    systemInstruction: {
      parts: [{ text: instructions(topics, attachments.length > 0) }],
    },
    contents: [
      {
        role: "user",
        parts: [
          { text: question },
          // After the question, so the question is what frames the file.
          ...attachments.map((file) => ({
            inlineData: { mimeType: file.mimeType, data: file.data },
          })),
        ],
      },
    ],
    generationConfig: {
      // Nothing here calls for invention, and the same question should get the
      // same answer twice.
      temperature: 0,
      // Generous, because the model's own reasoning is charged against this and
      // running out of room leaves an empty reply rather than a short one.
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  let payload: GeminiResponse | null = null;
  for (let attempt = 0; attempt < 2 && !payload; attempt++) {
    if (attempt > 0) await wait(RETRY_DELAY_MS);
    try {
      const response = await fetch(`${ENDPOINT}/${MODEL}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(
          attachments.length > 0 ? FILE_TIMEOUT_MS : TIMEOUT_MS
        ),
        cache: "no-store",
      });

      if (!response.ok) {
        // The body can echo the request, so log the status and nothing else.
        console.error(`Gemini help request failed: ${response.status}`);
        if (RETRY_ON.has(response.status)) continue;
        return null;
      }
      payload = (await response.json()) as GeminiResponse;
    } catch (error) {
      // A timeout or a dropped connection is worth one more go, for the same
      // reason a 503 is.
      console.error(
        "Gemini help request errored:",
        error instanceof Error ? error.message : "unknown"
      );
    }
  }
  if (!payload) return null;

  const text = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("")
    .trim();
  if (!text) return null;

  let parsed: { answer?: string | null; topicIds?: unknown };
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }

  const answer = typeof parsed.answer === "string" ? parsed.answer.trim() : "";
  if (!answer || answer.toLowerCase() === "null") return null;

  // Only ids that exist survive, so a hallucinated id cannot become a link.
  const known = new Set(topics.map((topic) => topic.id));
  const topicIds = Array.isArray(parsed.topicIds)
    ? parsed.topicIds.filter(
        (id): id is string => typeof id === "string" && known.has(id)
      )
    : [];

  return { answer, topicIds };
}
