/**
 * An invoice or a quotation from a message, planned and then saved.
 *
 * `planInvoice` only reads: billing settings, customers and the catalogue. It
 * matches the customer and each item, fills in what the catalogue knows (price,
 * HSN, unit, tax rate), works out the GST the same way the editor does, and
 * returns the whole bill for the person to check. Anything it cannot fill in
 * honestly — a price nobody gave, a customer it cannot find — comes back as a
 * problem rather than a guess.
 *
 * `runInvoice` writes, only after Confirm, and always as a DRAFT: a draft takes
 * no number, so a misread message never uses up an invoice number. The person
 * opens the draft and issues it from the editor, where every field can be seen.
 */

import { computeDocument, type LineInput } from "@/lib/billing/calc";
import { gstStateLabel, stateCodeFromGstin } from "@/lib/billing/gst-states";
import { addDays, todayIst } from "@/lib/billing/types";
import { formatCurrency } from "@/lib/format-currency";
import { TAX_RATE_VALUES } from "@/lib/tax-rates";
import type { CreateInvoiceRequest, InvoiceLineRequest } from "@/lib/help/invoice-parse";
import type { ActionResult, ActionRow, PlanProblem } from "@/lib/help/run-action";
import { fetchJson } from "@/lib/help/fetch-json";

/** A line as the documents API takes it. */
export interface PlannedLine {
  itemId: string | null;
  name: string;
  hsn: string | null;
  unit: string | null;
  quantity: string;
  unitPrice: string;
  priceIncludesTax: boolean;
  discountPercent: string;
  taxRate: string;
  cessRate: string;
}

export interface CreateInvoicePlan {
  kind: "create-invoice";
  title: string;
  rows: ActionRow[];
  note: string;
  confirmLabel: string;
  docType: "invoice" | "quotation";
  /** Null when the customer is new and is created on Confirm. */
  customerId: string | null;
  customerName: string;
  newCustomer: { customerName: string; phoneNumber: string; email: string; gstin: string } | null;
  /** The document as POST /api/billing/documents takes it, minus the customer id. */
  body: {
    issueDate: string;
    dueDate: string | null;
    placeOfSupply: string;
    supplyType: "tax_invoice" | "bill_of_supply";
    reference: string | null;
    notes: string | null;
    terms: string | null;
    lines: PlannedLine[];
    draft: true;
  };
}

interface SettingsResponse {
  ok?: boolean;
  error?: string;
  settings?: {
    defaultDueDays: number;
    quotationValidDays: number;
    roundOff: boolean;
    notes: string;
    terms: string;
  };
  seller?: { stateCode?: string | null; gstin?: string | null };
  gstStatus?: "registered" | "unregistered" | "unknown";
  canEdit?: boolean;
}

interface CustomerRow {
  id: string;
  customerName: string;
  companyName: string | null;
  phoneNumber: string;
  gstin: string | null;
  isActive?: boolean;
  removedAt?: string | null;
}

interface ItemRow {
  id: string;
  type: string;
  name: string;
  hsn: string | null;
  unit: string | null;
  taxRate: string;
  sellingPrice: string | null;
  priceIncludesTax: boolean;
}

const LABEL = { invoice: "invoice", quotation: "quotation" } as const;
const A_LABEL = { invoice: "an invoice", quotation: "a quotation" } as const;
const LIST = { invoice: "/billing/invoices", quotation: "/billing/quotations" } as const;
const NEW = { invoice: "/billing/invoices/new", quotation: "/billing/quotations/new" } as const;

function lower(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * "Cement bags" and "cement bag" are the same thing on a bill. "-es" is
 * dropped whole only after s, x, z, ch and sh ("boxes", "brushes"), so
 * "tiles" stays "tile"; "glass" and "brass" keep their s.
 */
function singular(value: string): string {
  return value.replace(/\b([a-z]{3,}?)(es|s)\b/g, (word, stem: string, end: string) => {
    if (/(?:ss|us|is)$/.test(word)) return word;
    if (end === "es") return /(?:[sxz]|ch|sh)$/.test(stem) ? stem : `${stem}e`;
    return stem;
  });
}

/** One match wins; two are a question for the person, not a guess. */
function pick<T>(rows: T[], tests: Array<(row: T) => boolean>): T | T[] {
  for (const test of tests) {
    const found = rows.filter(test);
    if (found.length === 1) return found[0];
    if (found.length > 1) return found;
  }
  return [];
}

export function matchCustomer(
  customers: CustomerRow[],
  wanted: { name: string; phone?: string; gstin?: string }
): CustomerRow | CustomerRow[] {
  const live = customers.filter((c) => !c.removedAt && c.isActive !== false);
  const name = lower(wanted.name);
  const tests: Array<(c: CustomerRow) => boolean> = [];
  if (wanted.gstin) tests.push((c) => lower(c.gstin) === lower(wanted.gstin));
  if (wanted.phone) tests.push((c) => c.phoneNumber.replace(/\D/g, "").endsWith(wanted.phone!));
  if (name) {
    tests.push((c) => lower(c.companyName) === name || lower(c.customerName) === name);
    tests.push((c) => singular(lower(c.companyName)) === singular(name) || singular(lower(c.customerName)) === singular(name));
    // A phone or GSTIN that found no one is a new customer, not "Ravi" inside
    // "Ravi Kumar Enterprises": only the whole name may still match.
    // Otherwise part of a name, in whole words: "Ravi" finds "Ravi Traders",
    // but "dal" never finds "Amit Mandal".
    if (!wanted.phone && !wanted.gstin) {
      const asked = words(name);
      tests.push((c) => hasWords(words(c.companyName ?? ""), asked) || hasWords(words(c.customerName ?? ""), asked));
    }
  }
  return pick(live, tests);
}

/**
 * "Bill Saree 2 nos silk", "Bill Dal 5 kg toor": the reader can't tell a
 * product from a person by the words alone, but the catalogue can. A customer
 * read from the words that is no customer's name but is an item's ("Saree"),
 * or part of one together with the first line ("Dal" + "toor" is "Toor Dal"),
 * goes back on the first line, and the plan asks who the bill is for. A phone,
 * an email or a GSTIN says it is a customer, so it stays, and so does a name
 * typed after "for" ("bill for Saree Palace").
 */
export function itemSaidAsCustomer(
  request: CreateInvoiceRequest,
  customers: CustomerRow[],
  items: ItemRow[]
): CreateInvoiceRequest {
  const name = request.customer.trim();
  if (!name || !request.customerBare || request.customerPhone || request.customerEmail || request.customerGstin || request.lines.length === 0) {
    return request;
  }
  const exact = (value: string | null | undefined) =>
    lower(value) === lower(name) || singular(lower(value)) === singular(lower(name));
  const live = customers.filter((c) => !c.removedAt && c.isActive !== false);
  if (live.some((c) => exact(c.companyName) || exact(c.customerName))) return request;
  const [first, ...rest] = request.lines;
  // The name and the first line together find one item that holds the name.
  const joined = (wanted: string) => {
    const found = matchItem(items, wanted);
    return !Array.isArray(found) && words(found.name).some((w) => words(name).includes(w));
  };
  if (!items.some((i) => exact(i.name)) && !joined(`${first.name} ${name}`) && !joined(`${name} ${first.name}`)) {
    return request;
  }
  return { ...request, customer: "", lines: [{ ...first, name: `${name} ${first.name}`.trim() }, ...rest] };
}

/** The words of a name, singular: "Blue pens" → ["blue", "pen"]. */
function words(value: string): string[] {
  return singular(lower(value))
    .split(/[^\p{L}\p{N}.]+/u)
    .filter(Boolean);
}

/** Whether `inner`'s words appear in `outer`, together and in order. */
function hasWords(outer: string[], inner: string[]): boolean {
  if (inner.length === 0 || inner.length > outer.length) return false;
  return outer.some((_, i) => inner.every((w, k) => outer[i + k] === w));
}

export function matchItem(items: ItemRow[], wanted: string): ItemRow | ItemRow[] {
  const name = lower(wanted);
  const asked = words(wanted);
  return pick(items, [
    (i) => lower(i.name) === name,
    (i) => singular(lower(i.name)) === singular(name),
    // Whole words only: "steel rod" finds "Steel rod 12mm", "blue pens"
    // finds "Pen", but "pencil" never finds "Pen".
    (i) => hasWords(words(i.name), asked) || hasWords(asked, words(i.name)),
  ]);
}

/**
 * "2 iPhone 15", "iPhone 15 2": the reader takes 15 as a price or a count, but it
 * is part of a catalogue item's name. When the name with that number finds an
 * item whose own name holds the number, the number is the name's, and the one
 * left over is read as a count or a price against the catalogue.
 *
 * A price marked as one ("12 steel rod at 750") is never moved: the 12 is the
 * count, even with "Steel rod 12 mm" in the catalogue.
 */
export function withNumberedName(asked: InvoiceLineRequest, items: ItemRow[]): InvoiceLineRequest {
  if (asked.price && !asked.priceGuessed) return asked;
  for (const [field, other] of [["price", "quantity"], ["quantity", "price"]] as const) {
    const n = asked[field];
    if (!n) continue;
    const found = matchItem(items, `${asked.name} ${n}`);
    if (Array.isArray(found) || !words(found.name).includes(n)) continue;
    const left = asked[other];
    const next: InvoiceLineRequest = { ...asked, name: found.name };
    delete next[field];
    delete next[other];
    delete next.priceGuessed;
    if (left) next.loose = left;
    return next;
  }
  return asked;
}

function customerLabel(c: CustomerRow): string {
  return c.companyName || c.customerName;
}

/** Up to 2 decimals for money, up to 3 for a quantity, as the API checks them. */
function money(value: string): string | null {
  return /^\d{1,10}(\.\d{1,2})?$/.test(value) ? value : null;
}
function quantity(value: string): string | null {
  return /^\d{1,7}(\.\d{1,3})?$/.test(value) && Number(value) > 0 ? value : null;
}

/** Works out the bill without saving any of it. */
/** Lines that are not in the catalogue, and which of them carry no HSN code. */
function catalogueNote(names: string[], withoutHsn: string[]): string {
  const one = names.length === 1;
  const base = `${names.join(", ")} ${one ? "is" : "are"} not in your catalogue, so ${one ? "it goes" : "they go"} on as a one-off line`;
  if (withoutHsn.length === 0) return `${base}.`;
  if (withoutHsn.length === names.length) return `${base} with no HSN code.`;
  return `${base}; ${withoutHsn.join(", ")} ${withoutHsn.length === 1 ? "has" : "have"} no HSN code.`;
}

export async function planInvoice(request: CreateInvoiceRequest): Promise<CreateInvoicePlan | PlanProblem> {
  const what = LABEL[request.docType];
  const newPage = { href: NEW[request.docType], linkLabel: `Create the ${what} in Billing` };

  if (request.lines.length === 0) {
    return {
      problem: `Tell me what goes on the ${what}, for example: create ${what} for ${request.customer || "Ravi Traders"}, 10 Cement bag at 450, 18% GST.`,
      ...newPage,
    };
  }
  if (!request.customer && !request.customerPhone && !request.customerGstin) {
    return {
      problem: `Who is the ${what} for? Say it like: create ${what} for Ravi Traders, then the items.`,
      ...newPage,
    };
  }
  const flat = request.discountAmount ?? request.lines.find((l) => l.discountAmount)?.discountAmount;
  if (flat) {
    return {
      problem: `A discount goes on ${A_LABEL[request.docType]} as a percent, so ₹${flat} off cannot be added as it is. Say it like "5% discount" for the whole bill, or "cement 10% off" for one item.`,
      ...newPage,
    };
  }

  const [settingsRes, customersRes, itemsRes] = await Promise.all([
    fetchJson<SettingsResponse>("/api/billing/settings"),
    fetchJson<{ ok?: boolean; customers?: CustomerRow[] }>("/api/customers"),
    fetchJson<{ ok?: boolean; items?: ItemRow[] }>("/api/billing/items"),
  ]);

  const s = settingsRes.data;
  if (!s?.ok || !s.settings) {
    return {
      problem: s?.error
        ? `${s.error}`
        : `I could not open Billing just now, so nothing was planned. Billing works inside an organization workspace; switch to one and try again.`,
      href: "/billing",
      linkLabel: "Open Billing",
    };
  }
  if (!s.canEdit) {
    return {
      problem: `Viewers cannot create ${A_LABEL[request.docType]}. Ask a member or an admin of your organization.`,
      href: "/billing",
      linkLabel: "Open Billing",
    };
  }
  const customers = customersRes.data?.customers;
  const items = itemsRes.data?.items;
  if (!customers) {
    return { problem: "I could not read your customers just now. Try again in a moment.", ...newPage };
  }
  // Without the catalogue every line would look new; better to ask again.
  if (!items) {
    return { problem: "I could not read your catalogue just now. Try again in a moment.", ...newPage };
  }
  // "Bill Saree 2 nos silk": Saree is an item, not a customer.
  if (request.customer && !itemSaidAsCustomer(request, customers, items).customer) {
    return {
      problem: `"${request.customer}" is an item in your catalogue, not a customer. Who is the ${what} for? Say it like: create ${what} for Ravi Traders, then the items.`,
      ...newPage,
    };
  }

  // The customer: found, or new with enough details to add, or a question back.
  let customerId: string | null = null;
  let customerName = request.customer;
  let customerGstin: string | null = request.customerGstin ?? null;
  let newCustomer: CreateInvoicePlan["newCustomer"] = null;
  const matched = matchCustomer(customers, {
    name: request.customer,
    phone: request.customerPhone,
    gstin: request.customerGstin,
  });
  if (!Array.isArray(matched)) {
    customerId = matched.id;
    customerName = customerLabel(matched);
    customerGstin = matched.gstin;
  } else if (matched.length > 1) {
    return {
      problem: `"${request.customer}" matches more than one customer: ${matched
        .slice(0, 6)
        .map(customerLabel)
        .join(", ")}. Say the full name.`,
      ...newPage,
    };
  } else if (request.customer && request.customerPhone && request.customerEmail) {
    newCustomer = {
      customerName: request.customer,
      phoneNumber: request.customerPhone,
      email: request.customerEmail,
      gstin: request.customerGstin ?? "",
    };
  } else {
    return {
      problem: `There is no customer called "${request.customer}". Add them in the ${what} editor with Create customer, or tell me their phone and email and I will add them: create ${what} for ${request.customer || "Name"} phone 98xxxxxxxx email name@example.com, then the items.`,
      ...newPage,
    };
  }

  const registered = s.gstStatus !== "unregistered";
  const sellerState = s.seller?.stateCode || stateCodeFromGstin(s.seller?.gstin) || null;
  const placeOfSupply = stateCodeFromGstin(customerGstin) || sellerState;
  if (!placeOfSupply) {
    return {
      problem:
        "Your GST state is not set, so I cannot tell CGST + SGST from IGST. Add the GSTIN in the company profile, or pick the state in Billing → Settings → Business and bank.",
      href: "/billing/settings",
      linkLabel: "Open Billing settings",
    };
  }
  const interstate = !!sellerState && placeOfSupply !== sellerState;

  // Each line: what was said, then what the catalogue knows, then a problem.
  const lines: PlannedLine[] = [];
  const notInCatalogue: string[] = [];
  const withoutHsn: string[] = [];
  const guessedTax: string[] = [];
  const keptRate: string[] = [];
  const readAs: string[] = [];
  for (const said of request.lines) {
    const asked = withNumberedName(said, items);
    const found = matchItem(items, asked.name);
    if (Array.isArray(found) && found.length > 1) {
      return {
        problem: `"${asked.name}" matches more than one item in your catalogue: ${found
          .slice(0, 6)
          .map((i) => i.name)
          .join(", ")}. Say the full item name.`,
        ...newPage,
      };
    }
    const item = Array.isArray(found) ? null : found;
    const line = planLine(asked, item, request);
    if ("problem" in line) return { ...line, ...newPage };
    if (!item) {
      notInCatalogue.push(line.name);
      if (!line.hsn) withoutHsn.push(line.name);
    } else if (words(asked.name).some((w) => !words(item.name).includes(w))) {
      // "cement less" found Cement: say so, as the extra words may have meant something.
      readAs.push(`"${asked.name}" as ${item.name}`);
    }
    if (registered && !asked.taxRate && !request.defaultTaxRate && !item) guessedTax.push(line.name);
    if (registered && item && !asked.taxRate && request.defaultTaxRate && line.taxRate !== request.defaultTaxRate) {
      keptRate.push(`${line.name} (${line.taxRate}%)`);
    }
    lines.push(registered ? line : { ...line, taxRate: "0" });
  }

  const settings = s.settings;
  const days = request.dueDays ?? (request.docType === "invoice" ? settings.defaultDueDays : settings.quotationValidDays);
  const issueDate = todayIst();
  const computed = computeDocument(lines as LineInput[], { interstate, roundOff: settings.roundOff });
  if (computed.tooLarge) {
    return { problem: "That bill is too large to save. Check the quantities and prices.", ...newPage };
  }
  const totals = computed.totals;

  const rows: ActionRow[] = [
    {
      label: "Customer",
      value: newCustomer
        ? `${customerName} — new, added on confirm (${newCustomer.phoneNumber}, ${newCustomer.email})`
        : customerName,
    },
    {
      label: "Place of supply",
      value: `${gstStateLabel(placeOfSupply)} — ${
        !registered ? "bill of supply, no GST" : interstate ? "IGST applies" : "CGST + SGST apply"
      }`,
    },
    ...lines.map((line, i) => ({
      label: `${line.quantity}${line.unit ? ` ${line.unit}` : ""} × ${line.name}`,
      value: `${formatCurrency(line.unitPrice)}${line.priceIncludesTax ? " incl. tax" : ""}${
        Number(line.discountPercent) > 0 ? ` · ${line.discountPercent}% off` : ""
      } · ${line.taxRate}% GST = ${formatCurrency(computed.lines[i].total)}`,
    })),
    { label: "Taxable value", value: formatCurrency(totals.taxableTotal) },
    ...(registered
      ? interstate
        ? [{ label: "IGST", value: formatCurrency(totals.igstTotal) }]
        : [
            { label: "CGST", value: formatCurrency(totals.cgstTotal) },
            { label: "SGST", value: formatCurrency(totals.sgstTotal) },
          ]
      : []),
    ...(Number(totals.roundOff) !== 0 ? [{ label: "Round off", value: formatCurrency(totals.roundOff) }] : []),
    { label: "Total", value: formatCurrency(totals.total) },
    { label: request.docType === "invoice" ? "Due date" : "Valid till", value: addDays(issueDate, days) },
  ];
  if (request.reference) rows.push({ label: "Reference", value: request.reference });

  const warnings = [
    readAs.length ? `I read ${readAs.join(", ")} from your catalogue; check the line if the other words meant something.` : "",
    notInCatalogue.length ? catalogueNote(notInCatalogue, withoutHsn) : "",
    guessedTax.length ? `No GST rate was given for ${guessedTax.join(", ")}, so it is 0%. Say "18% GST" to change it.` : "",
    keptRate.length
      ? `${keptRate.join(", ")} kept the GST rate from your catalogue rather than ${request.defaultTaxRate}%. Give the rate on that item's line to change it.`
      : "",
  ].filter(Boolean);

  return {
    kind: "create-invoice",
    title: request.docType === "invoice" ? "Create a draft invoice" : "Create a draft quotation",
    rows,
    note: [
      ...warnings,
      `This saves a DRAFT ${what}: it has no number yet, so nothing is used up. Open it to check, then click ${
        request.docType === "invoice" ? "Issue invoice" : "Issue quotation"
      }. Nothing is saved until you confirm.`,
    ].join(" "),
    confirmLabel: request.docType === "invoice" ? "Save draft invoice" : "Save draft quotation",
    docType: request.docType,
    customerId,
    customerName,
    newCustomer,
    body: {
      issueDate,
      dueDate: addDays(issueDate, days),
      placeOfSupply,
      supplyType: registered ? "tax_invoice" : "bill_of_supply",
      reference: request.reference ?? null,
      notes: settings.notes || null,
      terms: settings.terms || null,
      lines,
      draft: true,
    },
  };
}

/** One line: what was said wins, then the catalogue, then a problem. */
export function planLine(
  asked: InvoiceLineRequest,
  item: ItemRow | null,
  request: Pick<CreateInvoiceRequest, "defaultTaxRate" | "pricesIncludeTax" | "defaultDiscountPercent">
): PlannedLine | PlanProblem {
  let qty = asked.quantity;
  let price = asked.price;
  if (asked.loose) {
    // "Cement bag 10": a quantity when the catalogue has the price, else the price.
    if (!price && !qty && item?.sellingPrice) {
      // Near the catalogue price or above it ("tea 85" with tea at ₹90, "cement
      // 300" or "700" with cement at ₹450) it could be either, and 300 × ₹450 is
      // too costly a guess, so ask; a number in the thousands too. Well below
      // it, or many times a cheap price, it is a count: "pens 5" or "pens 100" at ₹8.
      const n = Number(asked.loose);
      const listed = Number(item.sellingPrice);
      const near = n >= listed * (n >= 100 ? 0.5 : 0.75) && n <= listed * 3;
      if (near || n >= 1000) {
        return {
          problem: `Is ${asked.loose} the quantity or the price of ${item.name}? Say "${asked.loose} ${item.name}" for the quantity, or "${item.name} at ${asked.loose}" for the price.`,
        };
      }
      qty = asked.loose;
    } else if (!price) price = asked.loose;
    else if (!qty) qty = asked.loose;
  }
  const fromCatalogue = !price && !!item?.sellingPrice;
  price = price ?? item?.sellingPrice ?? undefined;
  if (!price) {
    return {
      problem: `What is the price of ${asked.name}? It is not in your catalogue with a price. Say it like: ${asked.name} at 450.`,
    };
  }
  const unitPrice = money(String(Number(price).toFixed(2)).replace(/\.00$/, ""));
  if (!unitPrice) return { problem: `${price} is not a price I can use for ${asked.name}.` };
  const q = quantity(qty ?? "1");
  if (!q) return { problem: `${qty} is not a quantity I can use for ${asked.name}.` };

  // A catalogue item keeps its own rate unless its line says one; a rate for the
  // whole bill fills in the lines the catalogue does not know.
  const taxRate = asked.taxRate ?? (item ? String(Number(item.taxRate)) : request.defaultTaxRate) ?? "0";
  if (!TAX_RATE_VALUES.includes(taxRate)) {
    return {
      problem: `${taxRate}% is not one of the GST rates this app offers (${TAX_RATE_VALUES.join("%, ")}%). Say one of those.`,
    };
  }
  const discount = asked.discountPercent ?? request.defaultDiscountPercent ?? "0";
  if (Number(discount) > 100) return { problem: `A discount cannot be more than 100% (${asked.name}).` };

  return {
    itemId: item?.id ?? null,
    name: item?.name ?? asked.name,
    hsn: asked.hsn ?? item?.hsn ?? null,
    unit: asked.unit ?? item?.unit ?? null,
    quantity: q,
    unitPrice,
    // "All prices include GST" is about the prices typed; a catalogue price keeps
    // its own setting.
    priceIncludesTax:
      asked.priceIncludesTax ?? (fromCatalogue ? !!item?.priceIncludesTax : (request.pricesIncludeTax ?? false)),
    discountPercent: discount,
    taxRate,
    cessRate: "0",
  };
}

async function errorOf(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: unknown };
    if (typeof data.error === "string" && data.error) return data.error;
  } catch {
    // Not JSON: nothing worth passing on.
  }
  return `${fallback} (${response.status}).`;
}

/** Saves the draft. Called only after Confirm. */
export async function runInvoice(plan: CreateInvoicePlan): Promise<ActionResult> {
  const what = LABEL[plan.docType];
  try {
    let customerId = plan.customerId;
    let added = false;
    if (!customerId && plan.newCustomer) {
      const created = await fetch("/api/customers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(plan.newCustomer),
      });
      if (!created.ok) {
        return {
          ok: false,
          message: `The customer was not added, so no ${what} was saved: ${await errorOf(created, "Could not add the customer")}`,
          href: NEW[plan.docType],
          linkLabel: `Create the ${what} in Billing`,
        };
      }
      const data = (await created.json()) as { customer?: { id?: string } };
      customerId = data.customer?.id ?? null;
      if (!customerId) {
        return { ok: false, message: `The customer was added but I could not read it back, so no ${what} was saved.` };
      }
      // From here on the customer exists: a second go uses it rather than adding it again.
      added = true;
      plan.customerId = customerId;
    }

    const response = await fetch(`/api/billing/documents?type=${plan.docType}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...plan.body, customerId }),
    });
    if (!response.ok) {
      return {
        ok: false,
        message: `The ${what} was not saved: ${await errorOf(response, `Could not save the ${what}`)}${
          added ? ` ${plan.customerName} was added as a customer, so asking again uses them.` : ""
        }`,
        href: NEW[plan.docType],
        linkLabel: `Create the ${what} in Billing`,
      };
    }
    const data = (await response.json()) as { id?: string };
    return {
      ok: true,
      message: `Saved a draft ${what} for ${plan.customerName}${
        plan.newCustomer ? " (added as a new customer)" : ""
      }. Open it to check, then issue it to give it a number.`,
      href: data.id ? `${LIST[plan.docType]}/${data.id}` : LIST[plan.docType],
      linkLabel: data.id ? "Open the draft" : `Open ${what === "invoice" ? "Invoices" : "Quotations"}`,
    };
  } catch {
    return { ok: false, message: `That did not reach the server, so no ${what} was saved. Check your connection and try again.` };
  }
}
