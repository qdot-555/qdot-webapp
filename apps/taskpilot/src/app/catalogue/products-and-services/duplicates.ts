import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

/**
 * Two items are the same listing to a buyer when they carry the same name, so
 * names compare with the padding trimmed and the case ignored.
 */
function nameKey(name: string) {
  return name.trim().toLowerCase();
}

/**
 * Ids of the repeats: every item whose name an earlier item already used.
 *
 * The first one to carry a name is treated as the original and is never in the
 * set, so removing everything in it leaves exactly one of each name behind.
 */
export function duplicateIds(records: GoodsServiceRecord[]): Set<string> {
  const seen = new Set<string>();
  const repeats = new Set<string>();
  for (const record of records) {
    const key = nameKey(record.item);
    // An unnamed row is not a duplicate of another unnamed row; there is nothing
    // to compare, and the form will not let one be saved anyway.
    if (!key) continue;
    if (seen.has(key)) repeats.add(record.id);
    else seen.add(key);
  }
  return repeats;
}

/**
 * Whether some other item already goes by this name. `exceptId` is the item
 * being edited, which is allowed to keep its own name.
 */
export function nameTaken(
  records: GoodsServiceRecord[],
  name: string,
  exceptId?: string | null
): boolean {
  const key = nameKey(name);
  if (!key) return false;
  return records.some((r) => r.id !== exceptId && nameKey(r.item) === key);
}
