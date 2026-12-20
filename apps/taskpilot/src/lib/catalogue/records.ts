/**
 * What the catalogue batch routes accept as a stored record.
 *
 * The screens validate with `goodsServiceSchema` before they save, but the
 * server keeps whatever it is sent in `data` and later serves it to the shop,
 * so it checks again here. These schemas are the storage shape rather than the
 * form's rules: they check types, lengths and sizes, and leave business rules
 * (a required HSN, a price format) to the form. Records written by the
 * assistant, the invoice editor and older versions of the app, which the form
 * never saw, still fit. Limits are the form's or looser, never tighter.
 *
 * Unknown keys are dropped (Zod's default), so only fields the app knows about
 * reach the shop.
 */

import { z } from "zod";
import type { CatalogueCollectionKind } from "@/db/schema";

/** One item, images included, serialized. The request as a whole can be 8 MB. */
export const MAX_ITEM_RECORD_BYTES = 5 * 1024 * 1024;
/**
 * One image or video as a data URL. Videos are capped at 2 MB before encoding
 * (`MAX_VIDEO_BYTES`), which is about 2.7 MB as base64.
 */
export const MAX_MEDIA_DATA_URL_CHARS = 3 * 1024 * 1024;
/** One category, group or price list. A group lists item ids, so this is generous. */
export const MAX_COLLECTION_RECORD_BYTES = 512 * 1024;

const MAX_ID = 100;

const id = z.string().min(1).max(MAX_ID);
const text = (max: number) => z.string().max(max);
/** A timestamp as the client writes it (`toISOString()`). Not parsed: only its size matters here. */
const stamp = text(40);
/** A rupee amount as typed. The form checks the format; `columnsOf()` ignores a bad one. */
const amount = text(32);

/** An image or a video held inline, as `toMediaItem()` writes it. Nothing else can ride in here. */
const dataUrl = z
  .string()
  .max(MAX_MEDIA_DATA_URL_CHARS, "An image or video is too large.")
  .regex(/^data:(image|video)\/[a-z0-9.+-]+(;[a-z0-9=.+-]+)*;base64,[a-z0-9+/=]*$/i, {
    message: "An image or video is not a valid upload.",
  });

export const storedMediaItemSchema = z.object({
  id: text(MAX_ID),
  kind: z.enum(["image", "video"]),
  name: text(255),
  dataUrl,
});

/** The storage shape of `GoodsServiceRecord` (`@/lib/validations/goods-service`). */
export const storedGoodsServiceRecordSchema = z.object({
  id,
  createdAt: stamp.optional(),
  deletedAt: stamp.optional(),
  imageDataUrl: dataUrl.nullable().optional(),

  type: z.enum(["product", "service"]).optional(),
  item: text(200),
  sellingPrice: amount.optional(),
  sellingPriceTaxMode: z.enum(["without", "with"]).optional(),
  taxRate: text(10).optional(),
  gstTreatment: z.enum(["", "nil", "exempt", "non_gst"]).optional(),
  primaryUnit: text(50).optional(),
  hsn: text(20),
  purchasePrice: amount.optional(),
  purchasePriceTaxMode: z.enum(["without", "with"]).optional(),
  barcode: text(80).optional(),
  category: text(120).optional(),
  description: text(10_000).optional(),
  media: z.array(storedMediaItemSchema).max(10, "Up to 10 files per item.").optional(),

  serviceDuration: text(10).optional(),
  serviceLocation: z.enum(["", "at-customer", "at-provider", "remote"]).optional(),
  serviceIncludes: text(2000).optional(),
  serviceArea: text(400).optional(),
  serviceAvailability: text(240).optional(),
  serviceCancellation: text(1000).optional(),

  taxableValue: amount.optional(),
  tax: amount.optional(),
  invoiceValue: amount.optional(),
  total: amount.optional(),

  discount: amount.optional(),
  discountMode: z.enum(["percentage", "amount"]).optional(),
  lowStockAlert: text(20).optional(),
  showInOnlineStore: z.boolean().optional(),
  notForSale: z.boolean().optional(),
});

export type StoredGoodsServiceRecord = z.infer<typeof storedGoodsServiceRecordSchema>;

// --- Categories, groups and price lists (`collections-store.ts`) ------------

const name = text(120);
const description = text(1000).optional();

export const storedCategorySchema = z.object({
  id,
  name,
  description,
  createdAt: stamp.optional(),
});

export const storedGroupSchema = z.object({
  id,
  name,
  description,
  itemIds: z.array(text(MAX_ID)).max(5000).optional(),
  createdAt: stamp.optional(),
});

export const storedPriceListSchema = z.object({
  id,
  name,
  direction: z.enum(["increase", "decrease"]),
  mode: z.enum(["percentage", "amount"]),
  /** Kept as typed, so a half-entered value survives. */
  value: text(32),
  createdAt: stamp.optional(),
});

export const storedCollectionSchemas: Record<CatalogueCollectionKind, z.ZodType<{ id: string }>> = {
  category: storedCategorySchema,
  group: storedGroupSchema,
  price_list: storedPriceListSchema,
};

// --- Reading a batch --------------------------------------------------------

export type ParsedRecords<T> = { ok: true; records: T[] } | { ok: false; error: string };

export function duplicateIdError(noun: string) {
  return `Duplicate ${noun} id in one save.`;
}

/**
 * Validate every upsert in a batch, and refuse one that names an id twice.
 *
 * Neither store can send a duplicate on its own: each save is the diff of one
 * list, and the list is keyed by id (a legacy import drops repeats as it reads
 * them, in `readLegacyList()`). So a duplicate is a client bug, and
 * guessing which copy was meant would hide it; it is refused instead. (Left
 * in, it would also make the upsert fail: Postgres cannot update the same row
 * twice in one statement.)
 */
export function parseRecords<T extends { id: string }>(
  upserts: unknown[],
  schema: z.ZodType<T>,
  opts: { maxBytes: number; noun: string }
): ParsedRecords<T> {
  const records: T[] = [];
  const seen = new Set<string>();
  for (const raw of upserts) {
    const size = JSON.stringify(raw ?? null).length;
    if (size > opts.maxBytes) {
      const mb = Math.round((opts.maxBytes / (1024 * 1024)) * 10) / 10;
      return { ok: false, error: `One ${opts.noun} is too large to save (over ${mb} MB).` };
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: `One ${opts.noun} is not valid: ${describeIssue(parsed.error)}` };
    }
    if (seen.has(parsed.data.id)) return { ok: false, error: duplicateIdError(opts.noun) };
    seen.add(parsed.data.id);
    records.push(parsed.data);
  }
  return { ok: true, records };
}

function describeIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "invalid data.";
  const where = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
  return `${where}${issue.message}`;
}

export function parseItemRecords(upserts: unknown[]) {
  return parseRecords(upserts, storedGoodsServiceRecordSchema, {
    maxBytes: MAX_ITEM_RECORD_BYTES,
    noun: "item",
  });
}

export function parseCollectionRecords(kind: CatalogueCollectionKind, upserts: unknown[]) {
  return parseRecords(upserts, storedCollectionSchemas[kind], {
    maxBytes: MAX_COLLECTION_RECORD_BYTES,
    noun: kind === "price_list" ? "price list" : kind,
  });
}
