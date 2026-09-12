/**
 * Hello, answered as hello.
 *
 * Somebody's first message to a chat box is usually "hi" rather than a
 * question. Sending that to the model wastes a call and, because the help index
 * has no fact about saying hello, comes back as "I don't have an answer for
 * that" — which reads as a door being shut. So a greeting is answered here, by
 * name, instantly, and the starter questions underneath show what to ask next.
 *
 * The match is deliberately narrow: only a message that is a greeting and
 * nothing else. "hi how do i create a board" is a question with a hello on the
 * front, and belongs to the model.
 */

const GREETINGS = [
  "hi",
  "hii",
  "hiii",
  "hai",
  "hey",
  "heyy",
  "heya",
  "hello",
  "helo",
  "hlo",
  "yo",
  "hola",
  "namaste",
  "namaskara",
  "vanakkam",
  "good morning",
  "good afternoon",
  "good evening",
  "morning",
  "greetings",
  "how are you",
  "how are you doing",
  "how r u",
  "whats up",
  "sup",
  "anyone there",
  "are you there",
];

/** Words people pad a greeting with, which do not make it a question. */
const FILLER = new Set(["there", "bot", "buddy", "bro", "sir", "madam", "team", "please"]);

const GREETING_SET = new Set(GREETINGS);

/** True when the whole message is a greeting and nothing more. */
export function isGreeting(text: string): boolean {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  if (!cleaned) return false;

  const words = cleaned.split(" ");
  if (words.length > 4) return false;
  // Checked as typed first, because a greeting can contain a padding word
  // ("anyone there"), then again with the padding dropped ("hey bro").
  if (GREETING_SET.has(cleaned)) return true;

  const trimmed = words.filter((word) => !FILLER.has(word));
  if (trimmed.length === 0) return true; // "there?" on its own — not a question.
  return GREETING_SET.has(trimmed.join(" "));
}

/**
 * The reply. Uses the first name, the way a colleague would, and ends by asking
 * what they need so the box does not just sit there being friendly.
 */
export function greetingReply(name?: string | null): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  const hello = first ? `Hey ${first}!` : "Hey!";
  return `${hello} What would you like to know? Ask me about anything in this app — boards, your team, the shop, settings — and I'll point you at the page that does it.`;
}
