/**
 * "Make a board called Site Work" — read as an instruction, not a question.
 *
 * The assistant answers questions from the help index and reads figures off
 * orders. This is the third thing it does: it recognises when the person is
 * asking for something to be *done*, and works out exactly what.
 *
 * Nothing here writes anything. All this does is turn a sentence into a small,
 * checkable request — a kind, a name, maybe a board — which `run-action.ts` then
 * shows back for confirmation before a single row is created. That order matters:
 * every write lands in the shared database the whole team uses, so the person who
 * typed the sentence is the one who decides it was understood correctly.
 *
 * The parsing is deliberately literal. It does not try to be clever about a
 * sentence it half-understands, because a half-understood instruction that gets
 * confirmed anyway is worse than one that was never recognised — the help index
 * will answer "how do I create a board?" perfectly well.
 */

import type { CreateInvoiceRequest } from "@/lib/help/invoice-parse";

export type ActionKind =
  | "create-invoice"
  | "create-board"
  | "create-task"
  | "create-column"
  | "invite-member"
  | "create-item";

export interface CreateBoardRequest {
  kind: "create-board";
  /** What to call it, exactly as typed. */
  name: string;
}

export interface CreateTaskRequest {
  kind: "create-task";
  title: string;
  /** Which board, when the sentence said. */
  board?: string;
}

export interface CreateColumnRequest {
  kind: "create-column";
  name: string;
  /** Which board, when the sentence said. */
  board?: string;
}

export interface InviteMemberRequest {
  kind: "invite-member";
  /** Lower-cased, because that is how an address is stored and compared. */
  email: string;
  /** Left out when the sentence did not say, and then the plan says "member". */
  role?: "admin" | "member" | "viewer";
}

/**
 * A product or a service for the Products & Services catalogue.
 *
 * Only the parts the sentence actually said are here. Everything left out stays
 * out — a price nobody quoted, a tax rate nobody chose and an HSN code nobody
 * looked up are all things that would be wrong if they were invented, and an
 * item is perfectly saveable without them.
 */
export interface CreateItemRequest {
  kind: "create-item";
  /** What sort of listing. "item" on its own is read as a product. */
  type: "product" | "service";
  name: string;
  /** Rupees, digits only, exactly as said. */
  price?: string;
  /** True when the sentence said the price already has tax in it. */
  priceIncludesTax?: boolean;
  /** The percentage as said — checked against the rates on offer by the plan. */
  taxRate?: string;
  /** "kg", "hour", "piece" — how one of it is counted. */
  unit?: string;
  hsn?: string;
  category?: string;
}

export type ActionRequest =
  | CreateInvoiceRequest
  | CreateBoardRequest
  | CreateTaskRequest
  | CreateColumnRequest
  | InviteMemberRequest
  | CreateItemRequest;

/**
 * Asking about the app, not asking for something. "Can I create a board?" wants
 * to know whether the feature exists; "can you create a board called X" wants a
 * board. The first belongs to the help index.
 */
const ASKING =
  /^(how|where|why|what|which|who|when|is there|are there|does|do i|did i|can i|could i|should i|may i)\b/;

/** Ways of asking politely, which say nothing about what is wanted. */
const POLITE =
  /^(please|can you|could you|would you|will you|kindly|i want to|i need to|i would like to|i'd like to|let's|lets|help me)\s+/;

/** The verbs people use for making something. */
const VERB = /^(create|make|add|new|start|set ?up|open|register)\s+/;

/** "a", "the", "one more", "new" — noise in front of the noun. */
const FILLER = /^(a|an|the|one|another|new|fresh)\s+/;

/** Words between the noun and the name: "board called X", "task titled Y". */
const NAMED = /^(called|named|titled|for|with the name|with name|as)\s+/;

/**
 * Where a task's board is named: "… in Site Work", "… to the Site Work board".
 *
 * The leading `(.*\S)` is greedy on purpose, so it takes the *last* preposition in
 * the sentence and not the first. Without it, "Order cement in bulk in Site Work"
 * reads the board as "bulk in Site Work" — the name of the task swallows the
 * preposition that mattered.
 */
const IN_BOARD =
  /^(.*\S)\s+(?:in|into|to|on|under)\s+(?:the\s+)?([^,]{1,60}?)(?:\s+board)?$/i;

/**
 * An invitation needs a real address, so one has to be in the sentence.
 *
 * "Invite Ravi" names a person we cannot reach; the help index answers that
 * better than a guess at an address ever could.
 */
const EMAIL = /[^\s<>()[\]{},;:"']+@[^\s<>()[\]{},;:"']+\.[a-z]{2,}/i;

/** Asking for someone to be let in, one way or another. */
const INVITE = /\b(invite|invitation|invited|onboard)\b/i;

/** "as an admin", "as viewer" — the role, when it was said. */
const AS_ROLE = /\bas\s+(?:an?\s+)?(admin|administrator|member|viewer)\b/i;

/**
 * The details a catalogue item can carry in one sentence.
 *
 * Each one is looked for, and what it matched is cut out — so whatever is left
 * over is the name. They are taken in the order below rather than all at once:
 * "450 at 18% gst" would otherwise have "at 18" read as the price, because "at"
 * introduces a price and 18 is a number. Taking the percentage out first leaves
 * only the real price behind.
 */
const ITEM_DETAILS = [
  /** "hsn 7214", "HSN code: 998314". */
  /\bhsn(?:\s*code)?[:\s]*([0-9]{4,8})\b/i,
  /** "18% gst", "5 % tax", "12%". */
  /\b([0-9]{1,2}(?:\.[0-9]{1,2})?)\s*%(?:\s*(?:gst|tax|vat))?/i,
  /** "category building materials". */
  /\bcategory[:\s]+([^,]{1,60})/i,
  /** "per kg", "per hour". */
  /\bper\s+([a-z]{1,12})\b/i,
  /** "unit: kg". */
  /\bunit[:\s]+([a-z]{1,12})\b/i,
  /**
   * "₹450", "at ₹450", "Rs. 450", "INR 450.50".
   *
   * The word in front comes out with the figure. Leaving it behind put "Cement
   * Bag at" in the catalogue as the item's name.
   */
  /(?:\b(?:at|for|price|priced|costs?|costing)\s+)?(?:₹|\brs\.?|\binr)\s*([0-9]+(?:\.[0-9]{1,2})?)/i,
  /** "at 450", "for 1500", "price 320" — a figure with a word instead of a symbol. */
  /\b(?:at|for|price|priced|costs?|costing)\s+([0-9]+(?:\.[0-9]{1,2})?)\b/i,
] as const;

/** Which detail each pattern above found, in the same order. */
type ItemDetail = "hsn" | "taxRate" | "category" | "unit" | "unitWord" | "price" | "priceWord";
const ITEM_DETAIL_NAMES: ItemDetail[] = [
  "hsn",
  "taxRate",
  "category",
  "unit",
  "unitWord",
  "price",
  "priceWord",
];

/** "inclusive of tax", "including GST" — the price already has the tax in it. */
const TAX_INCLUSIVE = /\b(inclusive|including|incl\.?)\s*(?:of\s*)?(?:tax|gst)?\b/i;

/** The nouns that mean a catalogue listing rather than a board or a task. */
const ITEM_NOUNS = new Set(["product", "service", "item"]);

/** Trailing punctuation and the quotes people put around a name. */
function tidy(value: string): string {
  return value
    .replace(/^[\s"'“”‘’]+|[\s"'“”‘’.!?,;:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Strips a leading pattern, repeatedly, so "please can you add" is handled. */
function strip(text: string, pattern: RegExp): string {
  let out = text;
  for (let i = 0; i < 3; i++) {
    const next = out.replace(pattern, "");
    if (next === out) break;
    out = next;
  }
  return out;
}

/**
 * Reads a catalogue item out of one sentence.
 *
 * Details first, name last: every pattern that matches is cut out of the text,
 * and what survives is what the thing is called. That way "add a product Cement
 * Bag at ₹450 per bag, hsn 2523, 18% gst" gives up its four figures and still
 * leaves "Cement Bag" behind.
 *
 * Returns null when nothing is left to call it, because an item with no name is
 * not something anyone asked for.
 */
function parseItem(
  text: string,
  type: "product" | "service"
): CreateItemRequest | null {
  let rest = text;
  const found = new Map<ItemDetail, string>();

  ITEM_DETAILS.forEach((pattern, index) => {
    const match = pattern.exec(rest);
    if (!match) return;
    found.set(ITEM_DETAIL_NAMES[index], match[1]);
    rest = rest.slice(0, match.index) + " " + rest.slice(match.index + match[0].length);
  });

  const inclusive = TAX_INCLUSIVE.test(rest);
  if (inclusive) rest = rest.replace(TAX_INCLUSIVE, " ");

  // Separators the details were holding together — ", ," and a trailing "and".
  const name = tidy(
    rest
      .replace(/\s*,\s*(?=,|$)/g, "")
      .replace(/\s*,\s*/g, ", ")
      .replace(/\s+and\s*$/i, "")
  ).replace(/^,\s*|,\s*$/g, "");
  if (!name) return null;

  const price = found.get("price") ?? found.get("priceWord");
  const unit = found.get("unit") ?? found.get("unitWord");
  return {
    kind: "create-item",
    type,
    name,
    ...(price ? { price } : {}),
    ...(price && inclusive ? { priceIncludesTax: true } : {}),
    ...(found.has("taxRate") ? { taxRate: found.get("taxRate") } : {}),
    ...(unit ? { unit } : {}),
    ...(found.has("hsn") ? { hsn: found.get("hsn") } : {}),
    ...(found.has("category") ? { category: tidy(found.get("category")!) } : {}),
  };
}

/**
 * Turns a sentence into a request, or returns null when it is not one.
 *
 * Null is the common case and the safe one: everything that is not plainly an
 * instruction carries on to the order lookup and the help index.
 */
export function parseAction(question: string): ActionRequest | null {
  const text = tidy(question);
  if (!text) return null;
  if (ASKING.test(text.toLowerCase())) return null;

  let rest = strip(text, new RegExp(POLITE.source, "i"));

  // An invitation is recognised by the address in it, because that is the part
  // that has to be right — the rest of the sentence only says how to phrase it.
  const email = EMAIL.exec(rest)?.[0];
  if (email && (INVITE.test(rest) || /^(add|invite)\b/i.test(rest))) {
    const said = AS_ROLE.exec(rest)?.[1].toLowerCase();
    const role = said === "administrator" ? "admin" : said;
    return {
      kind: "invite-member",
      email: email.toLowerCase(),
      ...(role ? { role: role as "admin" | "member" | "viewer" } : {}),
    };
  }

  const verbed = rest.replace(new RegExp(VERB.source, "i"), "");
  if (verbed === rest) return null; // No verb, so nothing is being asked for.
  rest = strip(verbed, new RegExp(FILLER.source, "i"));

  const noun = /^(board|task|column|product|service|item)\b[\s:,-]*/i.exec(rest);
  if (!noun) return null;

  let remainder = strip(rest.slice(noun[0].length), new RegExp(NAMED.source, "i"));
  remainder = tidy(remainder);
  // "Create a board" on its own names nothing, so it is a question about how to
  // do it rather than an instruction to do it.
  if (!remainder) return null;

  const word = noun[1].toLowerCase();

  if (ITEM_NOUNS.has(word)) {
    // "item" says nothing about which of the two it is, so it is read as a
    // product — the same default the item form opens on, and the plan shows it
    // as "Product" for checking.
    return parseItem(remainder, word === "service" ? "service" : "product");
  }

  if (word === "board") {
    return { kind: "create-board", name: remainder };
  }

  const kind = word === "column" ? "create-column" : "create-task";

  // A task or a column may say which board it belongs on. The board is taken
  // from the last "in"/"to" in the sentence, which is where it is nearly always
  // said — and if that reads the name wrong, the confirmation step shows it
  // before anything is created.
  const inBoard = IN_BOARD.exec(remainder);
  if (inBoard) {
    const named = tidy(inBoard[1]);
    const board = tidy(inBoard[2]);
    if (named && board) {
      return kind === "create-column"
        ? { kind, name: named, board }
        : { kind, title: named, board };
    }
  }
  return kind === "create-column"
    ? { kind, name: remainder }
    : { kind, title: remainder };
}
