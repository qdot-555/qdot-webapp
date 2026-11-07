/**
 * GST state codes — the two digits every GSTIN starts with, and what an invoice
 * prints as the place of supply. Whether a sale is inside the seller's state
 * decides CGST + SGST versus IGST, so these codes are what that is compared on.
 */
export const GST_STATES: ReadonlyArray<{ code: string; name: string }> = [
  { code: "01", name: "Jammu and Kashmir" },
  { code: "02", name: "Himachal Pradesh" },
  { code: "03", name: "Punjab" },
  { code: "04", name: "Chandigarh" },
  { code: "05", name: "Uttarakhand" },
  { code: "06", name: "Haryana" },
  { code: "07", name: "Delhi" },
  { code: "08", name: "Rajasthan" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "10", name: "Bihar" },
  { code: "11", name: "Sikkim" },
  { code: "12", name: "Arunachal Pradesh" },
  { code: "13", name: "Nagaland" },
  { code: "14", name: "Manipur" },
  { code: "15", name: "Mizoram" },
  { code: "16", name: "Tripura" },
  { code: "17", name: "Meghalaya" },
  { code: "18", name: "Assam" },
  { code: "19", name: "West Bengal" },
  { code: "20", name: "Jharkhand" },
  { code: "21", name: "Odisha" },
  { code: "22", name: "Chhattisgarh" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "24", name: "Gujarat" },
  { code: "26", name: "Dadra and Nagar Haveli and Daman and Diu" },
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
  { code: "30", name: "Goa" },
  { code: "31", name: "Lakshadweep" },
  { code: "32", name: "Kerala" },
  { code: "33", name: "Tamil Nadu" },
  { code: "34", name: "Puducherry" },
  { code: "35", name: "Andaman and Nicobar Islands" },
  { code: "36", name: "Telangana" },
  { code: "37", name: "Andhra Pradesh" },
  { code: "38", name: "Ladakh" },
  // Exports: place of supply outside India, so IGST.
  { code: "96", name: "Foreign Country" },
  { code: "97", name: "Other Territory" },
];

const BY_CODE = new Map(GST_STATES.map((s) => [s.code, s.name]));

/** Place of supply for an export. */
export const FOREIGN_COUNTRY = "96";

export function isGstStateCode(code: string | null | undefined): code is string {
  return !!code && BY_CODE.has(code);
}

/** "Karnataka" for "29", or null for an unknown code. */
export function gstStateName(code: string | null | undefined): string | null {
  return (code && BY_CODE.get(code)) || null;
}

/** "29-Karnataka", the way invoices print the place of supply. */
export function gstStateLabel(code: string | null | undefined): string {
  if (!code) return "";
  const name = gstStateName(code);
  return name ? `${code}-${name}` : code;
}

const BY_NAME = new Map(GST_STATES.map((s) => [s.name.toLowerCase(), s.code]));

/** The code for a state written out by name ("Karnataka" → "29"), or null. */
export function stateCodeFromName(name: string | null | undefined): string | null {
  return BY_NAME.get(name?.trim().toLowerCase() ?? "") ?? null;
}

/** A GSTIN's shape: state code, PAN, entity number, Z, check character. */
export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** The state a GSTIN was registered in, or null when it does not start with one. */
export function stateCodeFromGstin(gstin: string | null | undefined): string | null {
  const code = gstin?.trim().slice(0, 2) ?? "";
  return isGstStateCode(code) ? code : null;
}

/**
 * States as picker options, found by name or GST code: "k" → Karnataka, Kerala;
 * "29" → Karnataka. Pass `withForeign: false` where only an Indian state fits.
 */
export function gstStateOptions({ withForeign = true }: { withForeign?: boolean } = {}) {
  return GST_STATES.filter((s) => withForeign || s.code !== FOREIGN_COUNTRY).map((s) => ({
    value: s.code,
    label: gstStateLabel(s.code),
    keywords: [s.name, s.code],
  }));
}
