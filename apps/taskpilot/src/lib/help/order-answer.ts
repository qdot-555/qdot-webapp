/**
 * "Give me the invoice for this" — answered from the order itself.
 *
 * Some questions are not about how the app works, they are about the asker's own
 * data: what did I order, what does it come to, how was it being paid for. No
 * amount of help text answers those, and no language model should be asked to —
 * it would be guessing at money. So this module reads the buyer's real orders and
 * lays out what is written on them, figure for figure.
 *
 * Two things it will not do, because the app cannot honestly do them:
 *
 * - It does not call the result a tax invoice. The seller raises that in
 *   Billing, from the order. What an order is, is the buyer's own record of
 *   what was agreed, and that is what this says it is.
 * - It does not report a payment as taken. There is no gateway behind this shop
 *   — see `src/app/marketplace/shop/payment.ts` — so the payment line says what
 *   was chosen at checkout, not what was charged.
 *
 * Pure: orders come in as an argument, so the shop, the assistant and the tests
 * all read them the same way.
 */

import { formatCurrency } from "@/lib/format-currency";
import {
  deliveryEstimate,
  isCancelled,
  type Order,
} from "@/app/marketplace/shop/orders";

/** An answer made of the asker's own figures, rather than of prose. */
export interface DataAnswer {
  title: string;
  /** Label and value, in the order they should be read. */
  rows: { label: string; value: string }[];
  /** What the figures do and do not mean. Always shown, never optional. */
  note: string;
  href?: string;
  linkLabel?: string;
}

/** An order number as the shop writes it: TP-20260911-A1B2. */
const ORDER_ID = /\bTP-\d{8}-[A-Z0-9]+\b/i;

/**
 * Asked about the app rather than about an order: "how do I pay for one?"
 *
 * "How much" and "how many" are let through, because they ask for a figure
 * rather than for instructions.
 */
const HOW_TO = /^(how(?! much| many)|where|why|what happens|can i|do i|does)\b/;

/**
 * "What are the payment modes I can record?" asks about the app too, but "what is my
 * order status?" asks about an order, so these only count as a how-to when
 * the question does not name the asker's own orders.
 */
const WHAT_IS = /^(what (?:is|are|can|do|does)|which|who)\b/;
const MY_ORDER = /\b(?:my|this|that) (?:last |latest |recent |previous )?(?:orders?|purchases?(?! orders?)|receipts?)\b/;
/** About the app's screens, even when it names an order: "what does this order status mean?". */
const SCREEN_WORD = /\b(?:mean|means|meaning|field|button|page|tab|template|format|setting|settings|column|icon)\b/;

/** Words that only ever mean "my order paperwork". */
const STRONG = /\b(receipt|receipts)\b/;

/**
 * "Invoice" alone, or "give me the invoice for this". Since Billing, an invoice
 * is also something this workspace raises — "cancel invoice", "change invoice
 * template" — so the word only means an order's paperwork when nothing else is
 * said, or when it is tied to an order.
 */
const PAPERWORK =
  /^(?:(?:give|send|get|show)(?: me)?\s+)?(?:the\s+|my\s+)?(?:invoice|bill)s?(?:\s+(?:for|of)\s+(?:this|that|it|my (?:last |latest )?(?:order|purchase)))?[?.!]*$/;

/** Words that mean it only when it is this person's own they are asking about. */
const SUBJECT = /\b(order|orders|purchase|purchases|payment|payments)\b/;
/** "How much did I pay": the asker's own. "How much did Ravi Traders pay" is a customer's. */
const PAID = /\b(?:paid|pay)\b/;
const SELF = /\b(?:i|my|me|mine)\b/;
/** "Payment received from Ravi Traders": money coming in from a customer. */
const FROM_CUSTOMER = /\b(?:received|collected|payments?)\s+from\b/;
const MINE =
  /\b(i|my|mine|this|that|these|those|last|latest|recent|previous|current|details|detail|status|summary|show|give|total|how much)\b/;

/** Asking about the lot, not about one. */
const PLURAL = /\b(orders|all|every|list|history|how many|purchases)\b/;

/**
 * Whether this is a question about the asker's own orders.
 *
 * "How do I pay for an order?" is about the app and belongs to the help index.
 * "Give me the invoice for this" is about an order and belongs here.
 */
export function isOrderQuestion(question: string): boolean {
  const text = question.toLowerCase().trim();
  if (!text) return false;
  if (ORDER_ID.test(text)) return true;
  if (HOW_TO.test(text)) return false;
  if (WHAT_IS.test(text) && (!MY_ORDER.test(text) || SCREEN_WORD.test(text))) return false;
  if (STRONG.test(text) || PAPERWORK.test(text)) return true;
  if (FROM_CUSTOMER.test(text)) return false;
  const subject = SUBJECT.test(text) || (PAID.test(text) && SELF.test(text));
  return subject && MINE.test(text);
}

function placedOn(order: Order): string {
  const at = new Date(order.placedAt);
  if (Number.isNaN(at.getTime())) return "—";
  return at.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function paymentValue(order: Order): string {
  const { label, detail } = order.payment;
  return detail ? `${label} — ${detail}` : label;
}

/** The most it makes sense to read out before the order page does it better. */
const MAX_LINES = 5;

/** One order, figure for figure. */
function oneOrder(order: Order): DataAnswer {
  const shown = order.lines.slice(0, MAX_LINES);
  const rows = [
    { label: "Placed", value: placedOn(order) },
    ...shown.map((line) => ({
      label: `${line.quantity} × ${line.item}`,
      value: formatCurrency(line.total),
    })),
    ...(order.lines.length > shown.length
      ? [
          {
            label: `and ${order.lines.length - shown.length} more item${
              order.lines.length - shown.length === 1 ? "" : "s"
            }`,
            value: "",
          },
        ]
      : []),
    { label: "Taxable value", value: formatCurrency(order.totals.taxable) },
    { label: "Tax", value: formatCurrency(order.totals.tax) },
    { label: "Total", value: formatCurrency(order.totals.total) },
    { label: "Payment chosen", value: paymentValue(order) },
  ];

  if (isCancelled(order)) {
    rows.push({
      label: "Status",
      value: order.cancelReason
        ? `Cancelled — ${order.cancelReason}`
        : "Cancelled",
    });
  } else {
    rows.push({ label: "Status", value: "Placed" });
    const eta = deliveryEstimate(order.placedAt);
    if (eta) rows.push({ label: "Expected by", value: eta });
  }

  rows.push({
    label: "Deliver to",
    value: `${order.address.name}, ${order.address.city} ${order.address.pincode}`,
  });

  return {
    title: `Order ${order.id}`,
    rows,
    note: isCancelled(order)
      ? "This is your own record of the order, kept in this browser — not a tax invoice; the seller raises that in Billing. Nothing was charged either way: the shop has no payment gateway, so the payment line is what you chose at checkout."
      : "This is your own record of the order, kept in this browser — not a tax invoice; the seller raises that in Billing. Nothing has been charged: the shop has no payment gateway, so the payment line is what you chose and the seller collects it directly. The date is an estimate, not a courier's promise.",
    href: `/marketplace/shop/orders/${order.id}`,
    linkLabel: "Open this order",
  };
}

/** The whole list, shortest useful form. */
/** As many as belong in an answer. Past this, the orders page is the better place. */
const LISTED = 10;

function everyOrder(orders: Order[]): DataAnswer {
  const shown = orders.slice(0, LISTED);
  const hidden = orders.length - shown.length;

  return {
    title: `${orders.length} order${orders.length === 1 ? "" : "s"} in this browser`,
    rows: shown.map((order) => ({
      label: `${order.id} · ${placedOn(order)}`,
      value: `${formatCurrency(order.totals.total)}${
        isCancelled(order) ? " · cancelled" : ""
      }`,
    })),
    // The count in the title is the real one, so a list shorter than it has to say
    // why. Silently showing ten of nineteen reads as "you have ten orders".
    note: `Newest first.${
      hidden > 0
        ? ` Showing the ${LISTED} most recent — ${hidden} older ${
            hidden === 1 ? "one is" : "ones are"
          } on Your orders.`
        : ""
    } Orders are kept in the browser they were placed from, so one placed on another device or another browser will not be listed here.`,
    href: "/marketplace/shop/orders",
    linkLabel: "Open Your orders",
  };
}

function noOrders(): DataAnswer {
  return {
    title: "No orders in this browser",
    rows: [],
    note: "Nothing has been ordered from this browser yet. Orders are kept in the browser they were placed from, so an order placed on another device will not show up here.",
    href: "/marketplace/shop",
    linkLabel: "Open the shop",
  };
}

function notFound(id: string): DataAnswer {
  return {
    title: `No order numbered ${id.toUpperCase()}`,
    rows: [],
    note: "Nothing in this browser carries that number. Check it against the list of your orders — and remember an order placed on another device is kept on that device.",
    href: "/marketplace/shop/orders",
    linkLabel: "Open Your orders",
  };
}

/**
 * Answers from `orders`, newest first, or returns null when the question was not
 * about them after all — in which case the caller carries on to the help index.
 */
export function answerAboutOrders(
  question: string,
  orders: Order[]
): DataAnswer | null {
  if (!isOrderQuestion(question)) return null;

  const asked = question.match(ORDER_ID)?.[0];
  if (asked) {
    const found = orders.find(
      (order) => order.id.toLowerCase() === asked.toLowerCase()
    );
    return found ? oneOrder(found) : notFound(asked);
  }

  if (orders.length === 0) return noOrders();
  if (PLURAL.test(question.toLowerCase()) && orders.length > 1) {
    return everyOrder(orders);
  }
  return oneOrder(orders[0]);
}
