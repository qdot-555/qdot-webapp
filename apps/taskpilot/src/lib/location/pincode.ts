import { formatDisplayName } from "@/lib/format-display-name";
import { normalizeIndianState } from "@/lib/location/india-states";

export interface PinCodeLookupResult {
  state: string;
  city: string;
  /** Post office / locality names for this PIN */
  areas: string[];
}

interface PostalPinCodeOffice {
  State?: string;
  District?: string;
  Name?: string;
}

interface PostalPinCodeResponse {
  Status?: string;
  Message?: string;
  PostOffice?: PostalPinCodeOffice[] | null;
}

interface VercelPincodeOffice {
  pincode?: string;
  office?: string;
  district?: string;
  state?: string;
}

interface VercelPincodeResponse {
  message?: string;
  data?: VercelPincodeOffice[];
}

/**
 * The PIN code directory this looks up, read on the server.
 *
 * In env because it is somebody else's free service: it has gone down before,
 * and swapping the host — for a mirror, or for a paid one — should not need a
 * release. The default is what it has always called, so an unset value behaves
 * exactly as before.
 */
const PIN_API_BASE = (
  process.env.PINCODE_API_BASE_URL?.trim() ||
  "https://postal-pincode-api.vercel.app/api/v1/pincode"
  // The PIN is appended with a slash below, so a value written with one on the
  // end would ask for "//560001" rather than for the PIN.
).replace(/\/+$/, "");

/** Title-case ALL CAPS district/state labels from upstream APIs. */
export function formatLocationLabel(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  return formatDisplayName(trimmed);
}

/** Parse postalpincode.in response (object or legacy array wrapper). */
export function parsePostalPinCodeResponse(
  raw: PostalPinCodeResponse | PostalPinCodeResponse[]
): PinCodeLookupResult | null {
  const data = Array.isArray(raw) ? raw[0] : raw;
  if (!data || data.Status !== "Success" || !data.PostOffice?.length) {
    return null;
  }

  const first = data.PostOffice[0];
  const rawState = first.State?.trim() ?? "";
  const state =
    normalizeIndianState(rawState) ?? formatLocationLabel(rawState);
  const district = first.District?.trim() ?? "";
  const city = formatLocationLabel(district || (first.Name?.trim() ?? ""));

  if (!state && !city) return null;

  const areas = [
    ...new Set(
      data.PostOffice.map((o) => o.Name?.trim())
        .filter((n): n is string => Boolean(n))
        .map(formatLocationLabel)
    ),
  ];

  return { state, city, areas };
}

/** Parse postal-pincode-api.vercel.app response. */
export function parseVercelPincodeResponse(
  data: VercelPincodeResponse
): PinCodeLookupResult | null {
  if (data.message !== "ok" || !data.data?.length) {
    return null;
  }

  const first = data.data[0];
  const rawState = first.state?.trim() ?? "";
  const state =
    normalizeIndianState(rawState) ?? formatLocationLabel(rawState);
  const district = first.district?.trim() ?? "";
  const city = formatLocationLabel(district);

  if (!state && !city) return null;

  const areas = [
    ...new Set(
      data.data
        .map((o) => o.office?.trim())
        .filter((n): n is string => Boolean(n))
        .map((name) => name.replace(/\s+S\.O$/i, "").trim())
        .map(formatLocationLabel)
    ),
  ];

  return { state, city, areas };
}

/** Server-side lookup (Vercel API — valid TLS). */
export async function fetchIndianPinCode(
  pinCode: string
): Promise<PinCodeLookupResult | null> {
  const trimmed = pinCode.trim();
  if (!/^\d{6}$/.test(trimmed)) return null;

  const res = await fetch(`${PIN_API_BASE}/${trimmed}`, {
    headers: { Accept: "application/json" },
    next: { revalidate: 60 * 60 * 24 },
  });

  if (!res.ok) return null;

  const data = (await res.json()) as VercelPincodeResponse;
  return parseVercelPincodeResponse(data);
}

/** Client-side lookup via app API (avoids third-party CORS). */
export async function lookupIndianPinCode(
  pinCode: string
): Promise<PinCodeLookupResult | null> {
  const trimmed = pinCode.trim();
  if (!/^\d{6}$/.test(trimmed)) return null;

  const res = await fetch(`/api/pincode/${trimmed}`);
  if (!res.ok) return null;

  const data = (await res.json()) as PinCodeLookupResult | { error?: string };
  if ("error" in data && data.error) return null;
  return data as PinCodeLookupResult;
}
