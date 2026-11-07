/**
 * "What can you do?" — answered here, in full, from what the app really has.
 *
 * It is the second thing everybody types after hello, and it is the one question
 * the help index cannot answer: every entry in it describes a part of TaskPilot,
 * and none of them describes the box itself. So the question used to come back as
 * "I don't have an answer for that", which is the worst possible reply — the
 * helper appears to not know what it is for.
 *
 * Answered locally, like a greeting: no request, no model, no waiting, and no
 * daily quota to run out of. That also keeps it honest, because the list below is
 * maintained next to the code that carries it out — `actions.ts` for the
 * instructions it understands, `order-answer.ts` for the figures it reads, and
 * `attachments.ts` for the files it can open. If something is dropped from those,
 * it has to be dropped from here, and nothing here is aspirational.
 *
 * The match is deliberately narrow, the same way `greeting.ts` is: whole phrases
 * only. "What can you do with a board?" is a question about boards and belongs to
 * the help index.
 */

/** What the box can do, and what it will not do. Shown as one card. */
export interface Capabilities {
  lead: string;
  can: string[];
  limits: string[];
}

/**
 * Phrases that are asking what this is, and nothing else. Written out rather
 * than pattern-matched so that adding one is a one-line decision and no real
 * question is ever swallowed by a clever regex.
 */
const ASKING_WHAT_IT_DOES = new Set([
  "what can you do",
  "what can you do for me",
  "what all can you do",
  "what all you can do",
  "what you can do",
  "what else can you do",
  "what can you help with",
  "what can you help me with",
  "what do you do",
  "what you do",
  "what you does",
  "what you will do",
  "what will you do",
  "what would you do",
  "what does this do",
  "what do you know",
  "what can you answer",
  "how can you help",
  "how can you help me",
  "how do you help",
  "can you help",
  "can you help me",
  "what are you",
  "what are you for",
  "who are you",
  "what is this",
  "what is this box",
  "what is this box for",
  "what can i ask",
  "what can i ask you",
  "what should i ask",
  "what should i ask you",
  "what are your capabilities",
  "your capabilities",
  "what are your features",
  "what are you able to do",
  "help",
  "help me",
]);

/** True when the whole message is asking what this box is for. */
export function isCapabilityQuestion(text: string): boolean {
  const cleaned = text
    .toLowerCase()
    // "u" and "ur" are how the question usually arrives on a phone.
    .replace(/[^a-z\s]/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((word) => (word === "u" ? "you" : word === "ur" ? "your" : word))
    .join(" ");
  return cleaned.length > 0 && ASKING_WHAT_IT_DOES.has(cleaned);
}

/**
 * The answer. Each line is something that works today: the instructions come
 * from `parseAction`, the figures from `answerAboutOrders`, the file types from
 * `ACCEPTED_TYPES`. The limits are not modesty — they are the three things
 * somebody needs to know before they type an instruction into a box that writes
 * to the workspace their whole team shares.
 */
export function capabilities(): Capabilities {
  return {
    lead: "I am the ask box for this app. Six things, and only these six:",
    can: [
      "Answer a question about TaskPilot — boards, your team, the shop, billing, settings — and give you the link to the page that does it.",
      "Make a draft invoice or quotation from what you type, like: create invoice for Ravi Traders, 10 Cement bag at 450, 18% GST. Items are matched to your catalogue, and a new customer is added if you give their phone and email.",
      "Read your billing figures: sales this year, what is to collect, overdue and unpaid invoices, what one customer owes, or one invoice by its number.",
      "Read your own order back to you: what you ordered, what it came to, and what you told us at checkout.",
      "Create something when you tell me to: a board, a column, a task, an invitation to your workspace, or a product or service in your catalogue.",
      "Read a file you attach — an image, a PDF, a text or CSV file — to answer a question about it.",
    ],
    limits: [
      "I show you exactly what I am about to create, and nothing is written until you press Confirm. An invoice or quotation is saved as a draft, so it takes no number until you issue it.",
      "I do not make figures up. A price, a code or a rate you did not say stays blank, and I tell you which ones.",
      "Ask me something outside this app and you get nothing back rather than a guess.",
    ],
  };
}
