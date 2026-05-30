/** States and union territories of India (official names). */
export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;

export type IndianState = (typeof INDIAN_STATES)[number];

const STATE_LOOKUP = new Map(
  INDIAN_STATES.map((s) => [s.toLowerCase(), s])
);

/** Map API / user variants to a canonical state name when possible. */
export function normalizeIndianState(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const exact = STATE_LOOKUP.get(trimmed.toLowerCase());
  if (exact) return exact;
  // Common API abbreviations / variants
  const aliases: Record<string, IndianState> = {
    "nct of delhi": "Delhi",
    "delhi nct": "Delhi",
    "orissa": "Odisha",
    "pondicherry": "Puducherry",
    "uttaranchal": "Uttarakhand",
  };
  return aliases[trimmed.toLowerCase()] ?? null;
}

export function isIndianState(value: string): boolean {
  return normalizeIndianState(value) !== null || STATE_LOOKUP.has(value.trim().toLowerCase());
}
