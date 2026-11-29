/**
 * "How much is to collect?", "show INV/26-27/0004", "how much does Ravi Traders
 * owe?" — answered from the workspace's own billing figures.
 *
 * The same rule as the order answers: money is read, never phrased by a model.
 * The figures come from the billing API the dashboard uses, laid out row by row,
 * with a link to the page that shows them.
 *
 * `billingQuestion` is pure and decides whether a message is one of these and
 * which kind. `answerBilling` does the reading.
 */

import type { DataAnswer } from "@/lib/help/order-answer";
import { fetchJson } from "@/lib/help/fetch-json";
import { formatCurrency } from "@/lib/format-currency";
import {
  balanceDue,
  DOC_TYPE_LABEL,
  PAYMENT_STATUS_LABEL,
  paymentStatus,
  type BillingDocType,
  type BillingDocumentSummary,
} from "@/lib/billing/types";

export type BillingQuestion =
  | { kind: "summary"; focus: SummaryFocus }
  | { kind: "document"; number: string; docType: BillingDocType }
  | { kind: "unpaid"; overdueOnly: boolean }
  | { kind: "customer"; name: string };

type SummaryFocus = "sales" | "month" | "received" | "collect" | "overdue" | "tax" | "quotations" | "all";

/**
 * A document number as Billing makes them: INV/26-27/0004, CN/26-27/0002. The
 * prefix is up to 5 letters, digits and dashes, as settings allow: GT-IN, 2A.
 */
const DOC_NUMBER = /(?<![A-Z0-9-])([A-Z0-9][A-Z0-9-]{0,4})\/(\d{2}-\d{2})\/(\d{1,6})([A-Z0-9/-]*)\b/i;

/** "How do I …" is a question for the help index. */
const HOW_TO = /^(how(?! much| many)|where (?:do|can|is the)|why|can i|do i|should i)\b/i;

/** Words that mean money coming in from sales, not a sales team or a sales call. */
const SALES_WORD =
  "\\bsales?\\b(?!\\s+(?:team|teams|person|persons|people|staff|reps?|executives?|manager|managers|department|dept|board|pipeline|calls?|meetings?|targets?))|\\bsold\\b|\\bsell\\b|\\brevenue\\b|\\bturnover\\b|\\binvoiced\\b|\\bbilled\\b|\\bbilling\\b";

/** Asking how many invoices: "invoices raised this month", "number of invoices". */
const INVOICE_COUNT =
  "\\bhow many invoices\\b|\\bnumber of invoices\\b|\\btotal invoices\\b|\\binvoices (?:raised|issued|made|created|sent)\\b";

const FOCUS: Array<[SummaryFocus, RegExp]> = [
  ["overdue", /\boverdue\b|\bpast due\b|\blate (?:payments?|invoices?|bills?)\b|\bpaying late\b/],
  // "Outstanding" alone could be issues or tasks; it needs money around it.
  ["collect", /\bto collect\b|\boutstanding (?:amount|balance|payments?|dues|money|invoices?|bills?)\b|\b(?:total|amount) outstanding\b|^(?:show |what(?: is|'s) )?(?:the |my |our )?outstanding[?.!]*$|\bpending (?:amount|payments?|collection)\b|\breceivables?\b|\b(?:owed|owe|due) (?:to us|to me)\b|\bbalance due\b|\bunpaid amount\b|\b(?:money|amount|payments?) (?:is |are )?(?:pending|due)\b|\bpending (?:money|dues)\b|\bhow much (?:is |are )?(?:still )?(?:pending|due|unpaid|outstanding)\b|\binvoices? (?:are |is )?(?:still )?(?:pending|unpaid|outstanding)\b|\b(?:pending|unpaid) invoices?\b/],
  ["tax", /\bgst (?:billed|collected|amount|liability)\b|\btax (?:billed|collected)\b|\bhow much gst\b/],
  // Money words around it: "I haven't received my invite" is not about payments.
  ["received", /\b(?:payments?|money|amount|cash) (?:received|collected|in)\b|\breceived (?:payments?|money|amount|so far|till now|this (?:month|year)|in total)\b|\btotal (?:received|collected)\b|\bhow much (?:did|have|has) (?:we |i |you )?(?:received?|got|collect(?:ed)?)\b|\bcollected (?:this (?:month|year)|so far|till now|in total)\b|\b(?:payment|cash|money|total|today'?s|monthly|this month'?s) collections?\b|\bcollections? (?:this|so far|till now|today|received)\b/],
  // "This month" only counts with a sales word: "my meetings this month" is not billing.
  ["month", new RegExp(`^(?=.*\\bthis month\\b)(?=.*(?:${SALES_WORD}|${INVOICE_COUNT}))|\\bmonth'?s? sales\\b|\\bmonthly sales\\b`)],
  ["quotations", /\bopen quot|\bquotations? (?:open|pending)\b|\bpending quot/],
  ["sales", new RegExp(`${SALES_WORD.replace("|\\bbilling\\b", "")}|${INVOICE_COUNT}|\\bbilling (?:this|for the) year\\b`)],
  ["all", /\bbilling (?:summary|figures|dashboard|report|status)\b|\bdashboard (?:figures|summary|numbers)\b|\bsummary of (?:billing|invoices|sales)\b/],
];

/**
 * "Create a board for my sales team", "invite Ravi to the sales board": a request
 * to do something. Invoices are read before this, so these go on to the actions.
 */
const ACTION =
  /^(?:please\s+|pls\s+|can you\s+|could you\s+)?(?:create|make|add|new|invite|assign|move|rename|delete|remove|start|set up|setup|build|schedule|remind)\b/i;

/** Words that start a phrase, not a customer's name: "how much is the amount due". */
const NOT_A_NAME =
  /^(?:the|a|an|this|that|these|those|all|still|total|my|our|it|its|there|now|currently|amount|money|balance|everything|anything|everyone|everybody|payments?|invoices?|bills?)\b/i;

/** Which document type a number's prefix most likely belongs to. */
function typeOfPrefix(prefix: string): BillingDocType {
  const p = prefix.toUpperCase();
  if (p === "QT" || p.startsWith("QUO") || p === "EST") return "quotation";
  if (p === "CN" || p === "CR") return "credit_note";
  if (p === "DN" || p === "DR") return "debit_note";
  if (p === "DC" || p === "DCH" || p === "CH") return "delivery_challan";
  return "invoice";
}

const ORDER_TALK = /\b(?:orders?|deliver(?:y|ies|ed)|shipments?|shipped|track(?:ing)?|parcels?|courier|cart)\b/;
const WORK_TALK = /\b(?:tasks?|boards?|cards?|columns?|projects?|to-?dos?|members?|teammates?|invites?|invitations?|emails?)\b/;
const BILLING_WORD = /\b(?:invoices?|invoiced|sales?|revenue|turnover|receivables?|collect(?:ed|ions?)?|gst|quotations?|credit notes?|debit notes?|billing)\b/;
/** Asking for an amount of money, not about some other thing that is pending. */
const MONEY_ASKED = /\b(?:how much|amount|money|payments?|dues|balance|rupees|rs\.?)\b|₹/i;

/** Whether this is a question about the workspace's billing figures, and which. */
export function billingQuestion(message: string): BillingQuestion | null {
  const text = message.trim();
  if (!text || HOW_TO.test(text) || ACTION.test(text)) return null;
  const lower = text.toLowerCase();

  const number = DOC_NUMBER.exec(text);
  if (number) {
    return { kind: "document", number: number[0].toUpperCase(), docType: typeOfPrefix(number[1]) };
  }

  // "Show my late orders", "my orders this month": a shop order, unless a
  // billing word says otherwise. Those go to the order answers.
  if (ORDER_TALK.test(lower) && !BILLING_WORD.test(lower)) return null;
  // "Show my overdue tasks", "which cards are late": the boards, not the books.
  if (WORK_TALK.test(lower) && !BILLING_WORD.test(lower)) return null;

  // "How much does Ravi Traders owe?", "balance of Ravi Traders", "dues from Ravi",
  // "how much is pending from Ravi Traders".
  // "Pending from" alone is not money: "leaves pending with HR", "documents
  // pending from Ravi". It needs "how much" or an amount word with it.
  const owes =
    /(?:how much (?:does|do|did|is)\s+)(.+?)\s+(?:owe|owes|pending|due|have to pay)\b/i.exec(text) ??
    /\bhow much (?:amount |money )?(?!(?:i|we|you)\s)(.+?)\s+(?:has|have|needs?) to pay\b/i.exec(text) ??
    /\b(?:balance|outstanding|dues|pending amount|overdue(?: amount)?|pending payments?|(?:unpaid|pending|overdue) invoices?)\s+(?:of|for|from)\s+(.+?)[?.!]*$/i.exec(text) ??
    (MONEY_ASKED.test(text)
      ? /\b(?:pending|due|overdue|outstanding|unpaid|to (?:collect|receive))\s+(?:amount\s+|payments?\s+)?(?:from|with)\s+(.+?)[?.!]*$/i.exec(text)
      : null);
  if (owes) {
    const name = owes[1]
      .replace(/^(?:the\s+)?(?:customer|client|party)\s+/i, "")
      // "… from Ravi Traders this month": the period is not part of the name.
      .replace(/\s+(?:this|last) (?:month|year|week)$|\s+(?:so far|till now|till date|as of today|today)$/i, "")
      .trim();
    if (
      name &&
      !/^\d/.test(name) &&
      !NOT_A_NAME.test(name) &&
      // "Pending invoices for last month", "for March", "for more than 60 days": a period.
      !/^(?:(?:this|last|next|previous|past) (?:month|week|year|quarter)|today|yesterday|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?: \d{2,4})?|(?:more than|over|above|older than|last) \d+ (?:days?|weeks?|months?))$/i.test(name) &&
      !/^(?:customers?|clients?|people|everyone|they|we|i|us|me|my customers?)$/i.test(name)
    ) {
      return { kind: "customer", name };
    }
  }

  // "Payment received from Ravi Traders", "how much did we sell to Ravi
  // Traders": one customer's figures, which the workspace totals are not.
  // Help or Gemini answers rather than the wrong figure.
  if (/\b(?:received|collected|collection|sales?|sold|sell|paid|pay)\b/i.test(text) && /\b(?:from|to|by|of)\s+(?:m\/s\.?\s+)?[A-Z][\w&.'-]*/.test(text)) {
    return null;
  }

  // "Invoices", not "bills": "show my pending bills" is the asker's own bills.
  // With "customers" they are the business's: "which customers have pending bills".
  if (/\b(?:list|show|which|who)\b.*\b(?:overdue|unpaid|pending)\b.*\b(?:invoices?|customers?)\b|\b(?:list|show|which|who)\b.*\bcustomers?\b.*\b(?:overdue|unpaid|pending)(?: (?:bills?|invoices?|payments?|dues|amounts?|balances?|money)\b|[?.!\s]*$)|\b(?:list|show|which)\b.*\binvoices?\b.*\b(?:overdue|unpaid|pending)\b|\bwho (?:has not|hasn't|have not|haven't) paid(?: (?:me|us|yet|their (?:invoices?|bills?)|the (?:invoices?|bills?)))?(?: yet)?[?.!\s]*$|\bwho owes(?: (?:me|us))?(?: (?:money|anything|payments?|dues|the most|most))?[?.!\s]*$/i.test(lower)) {
    return { kind: "unpaid", overdueOnly: /\boverdue\b|\blate\b/.test(lower) };
  }

  // Only with a billing word or a figure word, so "sales team" stays a help question.
  // "Outstanding amount", "this month sales": a figure word or a period counts too.
  const money = /\b(how much|how many|total|what (?:is|are)|what's|show|tell|give|my|our|amount|money|figures?|this (?:month|year)|so far|till now)\b/.test(lower);
  for (const [focus, pattern] of FOCUS) {
    // "Pending invoices" on its own needs no figure word: invoices are the
    // business's own. "Send reminder for pending invoices" is an action, not a figure.
    const ownInvoices =
      focus === "collect" &&
      /^(?:(?:all|the|my|our|any|list of)\s+)?(?:pending|unpaid|outstanding) invoices?(?: (?:list|please|pls|details))?[?.!]*$|^invoices? (?:are |is )?(?:still )?(?:pending|unpaid|outstanding)[?.!]*$/.test(lower.trim());
    if (pattern.test(lower) && (money || ownInvoices || focus === "all")) return { kind: "summary", focus };
  }
  return null;
}

interface SummaryResponse {
  ok?: boolean;
  error?: string;
  fy?: string;
  summary?: {
    salesFy: string;
    salesMonth: string;
    taxFy: string;
    invoicesFy: number;
    outstanding: string;
    overdue: string;
    overdueCount: number;
    receivedFy: string;
    openQuotations: number;
    openQuotationValue: string;
  };
}

interface ListResponse {
  ok?: boolean;
  error?: string;
  documents?: BillingDocumentSummary[];
  counts?: Record<string, number>;
  /** Count and balance due over every match, past the rows the list sends. */
  matched?: { count: number; due: string };
}

/** The body, whatever the status: billing routes explain a failure in `error`. */
async function getJson<T>(url: string): Promise<T | null> {
  return (await fetchJson<T>(url)).data;
}

function cannotRead(error?: string): DataAnswer {
  return {
    title: "I could not read your billing figures",
    rows: [],
    note: error
      ? error
      : "Billing did not answer just now. Billing works inside an organization workspace, so check the workspace in the header and try again.",
    href: "/billing",
    linkLabel: "Open Billing",
  };
}

const ORDER: Record<SummaryFocus, string[]> = {
  sales: ["Sales this year", "Invoices this year", "Sales this month"],
  month: ["Sales this month", "Sales this year"],
  received: ["Received this year", "To collect"],
  collect: ["To collect", "Overdue"],
  overdue: ["Overdue", "To collect"],
  tax: ["GST billed this year", "Sales this year"],
  quotations: ["Open quotations"],
  all: [],
};

export function summaryAnswer(focus: SummaryFocus, data: SummaryResponse): DataAnswer {
  const s = data.summary!;
  const all = [
    { label: "Sales this year", value: formatCurrency(s.salesFy) },
    { label: "Invoices this year", value: String(s.invoicesFy) },
    { label: "Sales this month", value: formatCurrency(s.salesMonth) },
    { label: "Received this year", value: formatCurrency(s.receivedFy) },
    { label: "GST billed this year", value: formatCurrency(s.taxFy) },
    { label: "To collect", value: formatCurrency(s.outstanding) },
    { label: "Overdue", value: `${formatCurrency(s.overdue)} · ${s.overdueCount} invoice${s.overdueCount === 1 ? "" : "s"}` },
    { label: "Open quotations", value: `${s.openQuotations} · ${formatCurrency(s.openQuotationValue)}` },
  ];
  const first = ORDER[focus];
  const rows = [
    ...first.map((label) => all.find((r) => r.label === label)!),
    ...all.filter((r) => !first.includes(r.label)),
  ];
  const links: Partial<Record<SummaryFocus, { href: string; linkLabel: string }>> = {
    received: { href: "/billing/payments", linkLabel: "Open Payments" },
    collect: { href: "/billing/invoices?status=unpaid&fy=", linkLabel: "Open unpaid invoices" },
    overdue: { href: "/billing/invoices?status=overdue&fy=", linkLabel: "Open overdue invoices" },
    quotations: { href: "/billing/quotations?status=open", linkLabel: "Open quotations" },
  };
  return {
    title: `Billing figures · FY ${data.fy ?? ""}`.trim(),
    rows,
    note: "From the Billing dashboard. The year runs April to March. To collect and Overdue count unpaid invoices from every year; drafts and cancelled invoices are not counted.",
    ...(links[focus] ?? { href: "/billing", linkLabel: "Open the Billing dashboard" }),
  };
}

function documentRows(doc: BillingDocumentSummary): DataAnswer["rows"] {
  const rows = [
    { label: "Customer", value: doc.customer?.name || "—" },
    { label: "Date", value: doc.issueDate },
  ];
  if (doc.docType === "invoice") {
    const status = paymentStatus(doc);
    rows.push(
      { label: "Due date", value: doc.dueDate ?? "—" },
      { label: "Total", value: formatCurrency(doc.total, doc.currency) },
    );
    if (Number(doc.netAdjustment ?? 0) !== 0) {
      rows.push({ label: "Credit / debit notes", value: formatCurrency(doc.netAdjustment, doc.currency) });
    }
    rows.push(
      { label: "Paid", value: formatCurrency(doc.amountPaid, doc.currency) },
      { label: "Balance due", value: formatCurrency(balanceDue(doc), doc.currency) },
      { label: "Status", value: PAYMENT_STATUS_LABEL[status] },
    );
  } else {
    rows.push(
      { label: "Total", value: formatCurrency(doc.total, doc.currency) },
      { label: "Status", value: doc.status.charAt(0).toUpperCase() + doc.status.slice(1) },
    );
  }
  return rows;
}

const PATH: Record<BillingDocType, string> = {
  invoice: "/billing/invoices",
  quotation: "/billing/quotations",
  credit_note: "/billing/credit-notes",
  debit_note: "/billing/debit-notes",
  delivery_challan: "/billing/delivery-challans",
};

async function documentAnswer(number: string, guess: BillingDocType): Promise<DataAnswer> {
  // The prefix is a guess (prefixes can be anything), so the other types are tried too.
  const order: BillingDocType[] = [guess, ...(["invoice", "quotation", "credit_note", "debit_note", "delivery_challan"] as const).filter((t) => t !== guess)];
  for (const type of order) {
    const data = await getJson<ListResponse>(
      `/api/billing/documents?type=${type}&q=${encodeURIComponent(number)}`
    );
    if (!data?.ok) return cannotRead(data?.error);
    const doc = data.documents?.find((d) => d.number.toUpperCase() === number.toUpperCase());
    if (doc) {
      return {
        title: `${DOC_TYPE_LABEL[doc.docType]} ${doc.number}`,
        rows: documentRows(doc),
        note: "Read from Billing just now. Open it to print, share, record a payment or raise a note.",
        href: `${PATH[doc.docType]}/${doc.id}`,
        linkLabel: `Open ${doc.number}`,
      };
    }
  }
  return {
    title: `No document numbered ${number}`,
    rows: [],
    note: "Nothing in this workspace carries that number. Drafts have no number until they are issued. Check the number, or search for it in the Invoices list.",
    href: "/billing/invoices",
    linkLabel: "Open Invoices",
  };
}

const LISTED = 8;

function owedRows(docs: BillingDocumentSummary[]) {
  return docs.slice(0, LISTED).map((d) => ({
    label: `${d.number} · ${d.customer?.name || "—"}`,
    value: `${formatCurrency(balanceDue(d), d.currency)} due${d.dueDate ? ` · by ${d.dueDate}` : ""}`,
  }));
}

/** How many match and what they owe: the server's figures, else the rows'. */
function owed(data: ListResponse, docs: BillingDocumentSummary[]): { count: number; due: number } {
  if (data.matched) return { count: data.matched.count, due: Number(data.matched.due) };
  return { count: docs.length, due: docs.reduce((acc, d) => acc + Number(balanceDue(d)), 0) };
}

async function unpaidAnswer(overdueOnly: boolean): Promise<DataAnswer> {
  const status = overdueOnly ? "overdue" : "unpaid";
  const data = await getJson<ListResponse>(`/api/billing/documents?type=invoice&status=${status}`);
  if (!data?.ok) return cannotRead(data?.error);
  const docs = [...(data.documents ?? [])].sort((a, b) => Number(balanceDue(b)) - Number(balanceDue(a)));
  const word = overdueOnly ? "overdue" : "unpaid";
  if (docs.length === 0) {
    return {
      title: `No ${word} invoices`,
      rows: [],
      note: overdueOnly ? "Every issued invoice is paid or still inside its due date." : "Every issued invoice is fully paid.",
      href: "/billing/invoices",
      linkLabel: "Open Invoices",
    };
  }
  const total = owed(data, docs);
  return {
    title: `${total.count} ${word} invoice${total.count === 1 ? "" : "s"} · ${formatCurrency(total.due)} due`,
    rows: owedRows(docs),
    note: `Largest balance first, from every financial year.${
      total.count > LISTED ? ` Showing ${LISTED} of ${total.count}; the rest are in the list.` : ""
    }`,
    href: `/billing/invoices?status=${status}&fy=`,
    linkLabel: `Open ${word} invoices`,
  };
}

async function customerAnswer(name: string): Promise<DataAnswer> {
  const data = await getJson<ListResponse>(
    `/api/billing/documents?type=invoice&status=unpaid&q=${encodeURIComponent(name)}`
  );
  if (!data?.ok) return cannotRead(data?.error);
  const docs = data.documents ?? [];
  const customers = [...new Set(docs.map((d) => d.customer?.name || "—"))];
  if (docs.length === 0) {
    return {
      title: `Nothing due from "${name}"`,
      rows: [],
      note: "No unpaid issued invoice matches that name, phone or GSTIN. Drafts and cancelled invoices are not counted. Check the spelling, or search in the Invoices list.",
      href: "/billing/invoices",
      linkLabel: "Open Invoices",
    };
  }
  const total = owed(data, docs);
  return {
    title: `${customers.length === 1 ? customers[0] : `"${name}"`} owes ${formatCurrency(total.due)}`,
    rows: owedRows(docs),
    note: `${total.count} unpaid invoice${total.count === 1 ? "" : "s"}, from every financial year.${
      customers.length > 1 ? ` The name matched more than one customer: ${customers.join(", ")}.` : ""
    }`,
    href: "/billing/invoices",
    linkLabel: "Open Invoices",
  };
}

/** Reads the figures and lays them out. */
export async function answerBilling(question: BillingQuestion): Promise<DataAnswer> {
  if (question.kind === "document") return documentAnswer(question.number, question.docType);
  if (question.kind === "unpaid") return unpaidAnswer(question.overdueOnly);
  if (question.kind === "customer") return customerAnswer(question.name);
  const data = await getJson<SummaryResponse>("/api/billing/summary");
  if (!data?.ok || !data.summary) return cannotRead(data?.error);
  return summaryAnswer(question.focus, data);
}
