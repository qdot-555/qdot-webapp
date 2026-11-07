/**
 * Custom fields: facts the organization wants on its invoices that GST does
 * not name, such as the buyer's order number or a batch on each line.
 *
 * A definition lives in billing settings. A document keeps its own copy of the
 * label, type and value at the time it was saved, so renaming or deleting a
 * definition later never rewrites a bill already given to a customer.
 */

import { z } from "zod";

export const CUSTOM_FIELD_TYPES = ["text", "number", "date", "dropdown"] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "Text",
  number: "Number",
  date: "Date",
  dropdown: "Dropdown",
};

export const CUSTOM_FIELD_PLACEMENTS = ["document", "line"] as const;
export type CustomFieldPlacement = (typeof CUSTOM_FIELD_PLACEMENTS)[number];

export const CUSTOM_FIELD_PLACEMENT_LABELS: Record<CustomFieldPlacement, string> = {
  document: "Once on the invoice",
  line: "On every line",
};

export const MAX_CUSTOM_FIELDS = 12;
export const MAX_DROPDOWN_OPTIONS = 20;
export const MAX_CUSTOM_VALUE_LENGTH = 120;

/**
 * Labels the invoice already prints with a field of its own. A custom field
 * with one of these would print the same fact twice, or a different one under
 * the same name.
 */
const RESERVED_LABELS = [
  "invoice number",
  "invoice no",
  "invoice date",
  "date",
  "due date",
  "gstin",
  "gst number",
  "gstin/uin",
  "pan",
  "hsn",
  "sac",
  "hsn/sac",
  "place of supply",
  "state",
  "state code",
  "bill to",
  "ship to",
  "e-way bill",
  "e-way bill number",
  "e-way bill no",
  "e-way bill date",
  "vehicle number",
  "vehicle no",
  "transporter",
  "distance",
  "quantity",
  "qty",
  "rate",
  "price",
  "discount",
  "taxable value",
  "tax",
  "cgst",
  "sgst",
  "igst",
  "cess",
  "amount",
  "total",
  "round off",
  "notes",
  "terms",
  "reverse charge",
  "irn",
];

export function normalizeLabel(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "");
}

export function isReservedLabel(label: string): boolean {
  return RESERVED_LABELS.includes(normalizeLabel(label));
}

export const customFieldDefinitionSchema = z
  .object({
    id: z.string().regex(/^cf_[a-z0-9_]{2,32}$/),
    label: z
      .string()
      .trim()
      .min(1, "Give the field a label.")
      .max(40, "A label is at most 40 characters."),
    type: z.enum(CUSTOM_FIELD_TYPES),
    placement: z.enum(CUSTOM_FIELD_PLACEMENTS),
    options: z
      .array(z.string().trim().min(1).max(40, "A dropdown choice is at most 40 characters."))
      .max(MAX_DROPDOWN_OPTIONS, `A dropdown has at most ${MAX_DROPDOWN_OPTIONS} choices.`)
      .default([]),
    printOnInvoice: z.boolean().default(true),
    requiredBeforeIssue: z.boolean().default(false),
    defaultValue: z.string().trim().max(MAX_CUSTOM_VALUE_LENGTH).default(""),
    enabled: z.boolean().default(true),
  })
  .superRefine((def, ctx) => {
    if (isReservedLabel(def.label)) {
      ctx.addIssue({ code: "custom", path: ["label"], message: `"${def.label}" is already printed on the invoice.` });
    }
    if (def.type === "dropdown" && def.options.length === 0) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "Add at least one choice to the dropdown." });
    }
    if (def.defaultValue) {
      const problem = valueProblem(def, def.defaultValue);
      if (problem) ctx.addIssue({ code: "custom", path: ["defaultValue"], message: `Default value: ${problem}` });
    }
  });

export type CustomFieldDefinition = z.infer<typeof customFieldDefinitionSchema>;

/** The definitions as a list: at most twelve, with no label used twice in one placement. */
export const customFieldListSchema = z
  .array(customFieldDefinitionSchema)
  .max(MAX_CUSTOM_FIELDS, `At most ${MAX_CUSTOM_FIELDS} custom fields.`)
  .superRefine((defs, ctx) => {
    const seen = new Set<string>();
    defs.forEach((def, i) => {
      const key = `${def.placement}:${normalizeLabel(def.label)}`;
      if (seen.has(key)) {
        ctx.addIssue({ code: "custom", path: [i, "label"], message: `"${def.label}" is used twice.` });
      }
      seen.add(key);
      if (defs.findIndex((d) => d.id === def.id) !== i) {
        ctx.addIssue({ code: "custom", path: [i, "id"], message: "Two fields share an id." });
      }
    });
  });

/** Fields the settings screen offers to switch on. None is added until the user does. */
export const CUSTOM_FIELD_LIBRARY: ReadonlyArray<Omit<CustomFieldDefinition, "id" | "enabled">> = [
  { label: "Buyer's order number", type: "text", placement: "document", options: [], printOnInvoice: true, requiredBeforeIssue: false, defaultValue: "" },
  { label: "Purchase order date", type: "date", placement: "document", options: [], printOnInvoice: true, requiredBeforeIssue: false, defaultValue: "" },
  { label: "Delivery note number", type: "text", placement: "document", options: [], printOnInvoice: true, requiredBeforeIssue: false, defaultValue: "" },
  { label: "Salesperson", type: "text", placement: "document", options: [], printOnInvoice: true, requiredBeforeIssue: false, defaultValue: "" },
  { label: "Project or cost centre", type: "text", placement: "document", options: [], printOnInvoice: true, requiredBeforeIssue: false, defaultValue: "" },
  { label: "Serial or batch", type: "text", placement: "line", options: [], printOnInvoice: true, requiredBeforeIssue: false, defaultValue: "" },
  { label: "Warranty until", type: "date", placement: "line", options: [], printOnInvoice: true, requiredBeforeIssue: false, defaultValue: "" },
];

export function newCustomFieldId(label: string): string {
  const slug = normalizeLabel(label).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 20) || "field";
  return `cf_${slug}_${Math.random().toString(36).slice(2, 7)}`;
}

function sameDay(v: string): boolean {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Why a value does not fit its field, or null when it does. Empty is always allowed here. */
export function valueProblem(def: Pick<CustomFieldDefinition, "type" | "options">, value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (v.length > MAX_CUSTOM_VALUE_LENGTH) return `at most ${MAX_CUSTOM_VALUE_LENGTH} characters.`;
  if (def.type === "number" && !/^-?\d+(\.\d+)?$/.test(v)) return "enter a number.";
  // Read back through a Date, which rolls "2026-02-30" over to March rather than refusing it.
  if (def.type === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !sameDay(v))) {
    return "enter a date.";
  }
  if (def.type === "dropdown" && !def.options.includes(v)) return "pick one of the choices.";
  return null;
}

/** What a document keeps of one field: enough to print it exactly as it was. */
export interface CustomFieldValue {
  id: string;
  label: string;
  type: CustomFieldType;
  value: string;
  print: boolean;
}

export const customFieldValuesInputSchema = z
  .record(z.string().max(40), z.string().max(MAX_CUSTOM_VALUE_LENGTH, `A custom field holds at most ${MAX_CUSTOM_VALUE_LENGTH} characters.`))
  // Today's fields plus ones a document kept after they were deleted from settings.
  .refine((v) => Object.keys(v).length <= MAX_CUSTOM_FIELDS * 2, "Too many custom field values.")
  .default({});

export class CustomFieldError extends Error {}

/**
 * Typed values turned into the copy a document stores: only fields that are
 * switched on for this placement, each value checked against its type, and
 * required ones present when `issuing`. Empty values are dropped.
 *
 * A document that already holds a copy keeps the label of each field it still
 * carries, so an edit after a rename does not relabel what was issued.
 */
export function snapshotCustomFields(
  defs: CustomFieldDefinition[],
  placement: CustomFieldPlacement,
  values: Record<string, string>,
  options: { issuing: boolean; kept?: CustomFieldValue[]; where?: string }
): CustomFieldValue[] {
  const kept = new Map((options.kept ?? []).map((k) => [k.id, k]));
  const where = options.where ? ` on ${options.where}` : "";
  const out: CustomFieldValue[] = [];
  for (const def of defs) {
    if (kept.has(def.id) || !def.enabled || def.placement !== placement) continue;
    const value = (values[def.id] ?? "").trim();
    if (!value) {
      if (options.issuing && def.requiredBeforeIssue) {
        throw new CustomFieldError(`Fill in ${def.label}${where} before issuing.`);
      }
      continue;
    }
    const problem = valueProblem(def, value);
    if (problem) throw new CustomFieldError(`${def.label}${where}: ${problem}`);
    out.push({ id: def.id, label: def.label, type: def.type, value, print: def.printOnInvoice });
  }
  // A field the document already carries stays as it was issued: its label,
  // type and print setting, whether the definition has since been switched
  // off, moved, changed or deleted. Only the value can be edited, and a
  // dropdown's value is not held to choices removed since.
  for (const old of options.kept ?? []) {
    const value = (values[old.id] ?? "").trim();
    if (!value) {
      const def = defs.find((d) => d.id === old.id);
      if (options.issuing && def?.enabled && def.placement === placement && def.requiredBeforeIssue) {
        throw new CustomFieldError(`Fill in ${old.label}${where} before issuing.`);
      }
      continue;
    }
    // Checked as text, so its length is still held to the limit.
    const problem = valueProblem({ type: old.type === "dropdown" ? "text" : old.type, options: [] }, value);
    if (problem) throw new CustomFieldError(`${old.label}${where}: ${problem}`);
    out.push({ ...old, value });
  }
  return out;
}

/** A stored copy read back; anything malformed is skipped. */
export function readCustomFieldValues(raw: unknown): CustomFieldValue[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r) => {
    if (!r || typeof r !== "object") return [];
    const { id, label, type, value, print } = r as Record<string, unknown>;
    if (typeof id !== "string" || typeof label !== "string" || typeof value !== "string") return [];
    return [
      {
        id,
        label,
        type: (CUSTOM_FIELD_TYPES as readonly string[]).includes(type as string) ? (type as CustomFieldType) : "text",
        value,
        print: print !== false,
      },
    ];
  });
}

/** Values keyed by field id, for an editor to start from. */
export function valuesById(fields: CustomFieldValue[]): Record<string, string> {
  return Object.fromEntries(fields.map((f) => [f.id, f.value]));
}

/** A date value as an invoice prints it, "05 Aug 2026"; anything else as typed. */
export function printedValue(field: Pick<CustomFieldValue, "type" | "value">): string {
  if (field.type !== "date") return field.value;
  const d = new Date(`${field.value}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return field.value;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}
