/**
 * Units of measure offered by the Primary Unit picker.
 *
 * `code` is what gets stored on a record; `label` is the long form shown beside
 * it. The first eight are the ones the reference product (Swipe) surfaces at the
 * top of its list, in that order; the rest are the remaining GST unit quantity
 * codes, so the picker covers every unit an invoice can legally use.
 */
export interface Unit {
  code: string;
  label: string;
}

export const UNITS: Unit[] = [
  { code: "OTH", label: "OTHERS" },
  { code: "PCS", label: "PIECES" },
  { code: "NOS", label: "NUMBERS" },
  { code: "KGS", label: "KILOGRAMS" },
  { code: "UNT", label: "UNITS" },
  { code: "BOX", label: "BOX" },
  { code: "PAC", label: "PACKS" },
  { code: "EACH", label: "EACH" },
  { code: "BAG", label: "BAGS" },
  { code: "BAL", label: "BALE" },
  { code: "BDL", label: "BUNDLES" },
  { code: "BKL", label: "BUCKLES" },
  { code: "BOU", label: "BILLIONS OF UNITS" },
  { code: "BTL", label: "BOTTLES" },
  { code: "BUN", label: "BUNCHES" },
  { code: "CAN", label: "CANS" },
  { code: "CBM", label: "CUBIC METERS" },
  { code: "CCM", label: "CUBIC CENTIMETERS" },
  { code: "CMS", label: "CENTIMETERS" },
  { code: "CTN", label: "CARTONS" },
  { code: "DOZ", label: "DOZENS" },
  { code: "DRM", label: "DRUMS" },
  { code: "GGK", label: "GREAT GROSS" },
  { code: "GMS", label: "GRAMMES" },
  { code: "GRS", label: "GROSS" },
  { code: "GYD", label: "GROSS YARDS" },
  { code: "KLR", label: "KILOLITRE" },
  { code: "KME", label: "KILOMETRE" },
  { code: "LTR", label: "LITRES" },
  { code: "MLT", label: "MILLILITRE" },
  { code: "MTR", label: "METERS" },
  { code: "MTS", label: "METRIC TON" },
  { code: "PRS", label: "PAIRS" },
  { code: "QTL", label: "QUINTAL" },
  { code: "ROL", label: "ROLLS" },
  { code: "SET", label: "SETS" },
  { code: "SQF", label: "SQUARE FEET" },
  { code: "SQM", label: "SQUARE METERS" },
  { code: "SQY", label: "SQUARE YARDS" },
  { code: "TBS", label: "TABLETS" },
  { code: "TGM", label: "TEN GROSS" },
  { code: "THD", label: "THOUSANDS" },
  { code: "TON", label: "TONNES" },
  { code: "TUB", label: "TUBES" },
  { code: "UGS", label: "US GALLONS" },
  { code: "YDS", label: "YARDS" },
];

/** The long form for a stored code, or null when it is not a known unit. */
export function unitLabel(code: string): string | null {
  return UNITS.find((u) => u.code === code)?.label ?? null;
}

/** Units whose code or label contains `query` (case-insensitive). */
export function searchUnits(query: string): Unit[] {
  const q = query.trim().toUpperCase();
  if (!q) return UNITS;
  return UNITS.filter((u) => u.code.includes(q) || u.label.includes(q));
}
