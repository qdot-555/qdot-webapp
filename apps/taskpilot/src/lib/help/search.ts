/**
 * Matching a typed question to the help topics.
 *
 * Deliberately dumb: words in, keyword scores out, no model and no network. The
 * one behaviour that matters is what happens when nothing matches — the answer
 * is an empty list, and the caller says so, rather than returning the closest
 * topic and letting a confident-looking paragraph stand in for an answer.
 */

import { HELP_TOPICS } from "@/lib/help/registry";
import type { HelpTopic } from "@/lib/help/types";

/**
 * Words that carry no meaning in a question about software. Dropping them stops
 * "how do I add a task" from scoring every topic whose answer says "you".
 */
const STOPWORDS = new Set([
  "a",
  "about",
  "am",
  "an",
  "and",
  "any",
  "anything",
  "are",
  "as",
  "at",
  "be",
  "been",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "for",
  "from",
  "get",
  "gets",
  "has",
  "have",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "me",
  "my",
  "of",
  "on",
  "one",
  "or",
  "our",
  "please",
  "should",
  "so",
  "some",
  "tell",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "to",
  "up",
  "us",
  "use",
  "want",
  "was",
  "we",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
]);

/**
 * Lowercase, and everything that is not a letter or digit becomes a gap.
 *
 * "E-invoice" and "e way bill" are joined into one word first: split, the
 * "invoice" in them would match every invoice question there is.
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/\be[\s-]*(invoic|way\b)/g, "e$1")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokens(text: string): string[] {
  const normalized = normalize(text);
  if (!normalized) return [];
  return normalized.split(" ");
}

/** The words of a question worth matching on. */
function queryWords(query: string): string[] {
  const seen = new Set<string>();
  for (const word of tokens(query)) {
    if (word.length < 2 || STOPWORDS.has(word)) continue;
    seen.add(word);
  }
  return [...seen];
}

/**
 * Whether a query word and a topic word are the same word.
 *
 * Plurals and the odd suffix are the only stemming here: "boards" reaches
 * "board", "reports" reaches "report". The four-character floor keeps "can"
 * away from "cancel" and "pin" away from "pincode", which are different
 * questions with different answers.
 */
function sameWord(queryWord: string, topicWord: string): boolean {
  if (queryWord === topicWord) return true;
  const [shorter, longer] =
    queryWord.length < topicWord.length
      ? [queryWord, topicWord]
      : [topicWord, queryWord];
  return shorter.length >= 4 && longer.startsWith(shorter);
}

function matchesAny(queryWord: string, topicWords: string[]): boolean {
  return topicWords.some((word) => sameWord(queryWord, word));
}

interface Indexed {
  topic: HelpTopic;
  order: number;
  /** Multi-word keywords, matched against the whole question. */
  phrases: string[];
  keywordWords: string[];
  questionWords: string[];
  answerWords: string[];
}

/**
 * Indexes already built, keyed by the topic list they were built from.
 *
 * Tokenising every keyword, question and answer of every topic is the expensive
 * part of a search, and it produced the same result on every question because
 * `HELP_TOPICS` is a module constant. Keyed by the array itself so a test passing
 * its own topics gets its own index, and weak so a temporary list is not held
 * alive by this. The one thing this cannot survive is a list added to in place
 * after its first search; nothing does that — the registry is assembled once when
 * the module loads and read from there on.
 */
const built = new WeakMap<HelpTopic[], Indexed[]>();

function index(topics: HelpTopic[]): Indexed[] {
  const cached = built.get(topics);
  if (cached) return cached;
  const fresh = buildIndex(topics);
  built.set(topics, fresh);
  return fresh;
}

function buildIndex(topics: HelpTopic[]): Indexed[] {
  return topics.map((topic, order) => ({
    topic,
    order,
    phrases: topic.keywords
      .map((keyword) => normalize(keyword))
      .filter((keyword) => keyword.includes(" ")),
    keywordWords: topic.keywords.flatMap((keyword) => tokens(keyword)),
    questionWords: tokens(topic.question),
    answerWords: tokens(topic.answer),
  }));
}

/**
 * A phrase in the keywords is worth more than the words it is made of, a
 * keyword more than a word in the question, and a word in the question more
 * than one buried in the answer. Below `MIN_SCORE` the match is one stray word
 * in a paragraph, which is not an answer to anything.
 */
const PHRASE_SCORE = 5;
const KEYWORD_SCORE = 4;
const QUESTION_SCORE = 2;
const ANSWER_SCORE = 1;
const MIN_SCORE = 3;

/**
 * Words that put a question in Billing. "Discount", "tax" and "payment" mean one
 * thing in the shop and another on an invoice; said next to one of these, the
 * Billing topic is the one being asked about.
 */
const BILLING_TALK =
  /\b(?:invoices?|bills?|billing|quotations?|quotes?|estimates?|gst|gstin|igst|cgst|sgst|hsn|sac|tds|eway|einvoic\w*|irn|credit notes?|debit notes?|customers?)\b/;
const BILLING_LIFT = 3;

function score(entry: Indexed, query: string, words: string[]): number {
  let total = 0;

  // Padded, so a phrase only matches whole words: "t c" (from "T&C") is not in
  // "what can".
  const normalizedQuery = ` ${normalize(query)} `;
  for (const phrase of entry.phrases) {
    if (normalizedQuery.includes(` ${phrase} `)) total += PHRASE_SCORE;
  }

  for (const word of words) {
    if (matchesAny(word, entry.keywordWords)) total += KEYWORD_SCORE;
    else if (matchesAny(word, entry.questionWords)) total += QUESTION_SCORE;
    else if (matchesAny(word, entry.answerWords)) total += ANSWER_SCORE;
  }

  return total;
}

/**
 * The topics that answer a question, best first.
 *
 * Empty when the question has nothing to go on — an unknown subject, or only
 * filler words. Callers must treat that as "no answer" and say so.
 */
export function searchHelp(
  query: string,
  limit = 3,
  topics: HelpTopic[] = HELP_TOPICS
): HelpTopic[] {
  const words = queryWords(query);
  if (words.length === 0) return [];
  const billingTalk = BILLING_TALK.test(normalize(query));

  return index(topics)
    .map((entry) => {
      const base = score(entry, query, words);
      // Only a tie-breaker on top of a real match, never a match on its own.
      const lift = billingTalk && base > 0 && entry.topic.id.startsWith("billing-") ? BILLING_LIFT : 0;
      return { entry, score: base + lift };
    })
    .filter((scored) => scored.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score || a.entry.order - b.entry.order)
    .slice(0, Math.max(0, limit))
    .map((scored) => scored.entry.topic);
}
