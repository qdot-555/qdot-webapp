/** Supported countries (expand as needed). India is the primary market. */
export const COUNTRY_OPTIONS = [
  { value: "India", label: "India" },
  { value: "United States", label: "United States" },
  { value: "United Kingdom", label: "United Kingdom" },
  { value: "Canada", label: "Canada" },
  { value: "Australia", label: "Australia" },
  { value: "Singapore", label: "Singapore" },
  { value: "United Arab Emirates", label: "United Arab Emirates" },
  { value: "Germany", label: "Germany" },
  { value: "France", label: "France" },
  { value: "Japan", label: "Japan" },
  { value: "Other", label: "Other" },
] as const;

export type CountryValue = (typeof COUNTRY_OPTIONS)[number]["value"];

export const DEFAULT_COUNTRY: CountryValue = "India";

export function isIndia(country: string): boolean {
  return country.trim().toLowerCase() === "india";
}

export function isKnownCountry(country: string): boolean {
  const normalized = country.trim().toLowerCase();
  return COUNTRY_OPTIONS.some((c) => c.value.toLowerCase() === normalized);
}
