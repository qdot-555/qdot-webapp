/**
 * Filling the address in for the buyer, so a checkout is a few taps rather than
 * eight fields.
 *
 * Two lookups, both free and neither needing a key — an API key in the browser
 * would be public anyway, and address autofill should not depend on someone's
 * billing account being set up:
 *
 * - **PIN code → place**, from India Post's own public directory. Typing six
 *   digits fills the city, the state and offers the localities in that PIN.
 * - **Coordinates → address**, from OpenStreetMap's Nominatim, behind the
 *   browser's own "allow location" prompt. Nothing is sent anywhere until the
 *   buyer taps the button and the browser asks them.
 *
 * Every call can fail — no signal, permission refused, service down — and none
 * of them is required: an address typed by hand is just as good. So each returns
 * null instead of throwing, and the caller keeps the form open either way.
 */

import type { AddressDraft } from "./address";

/** The subset of `fetch` used here, so a test can pass its own. */
export type FetchLike = (
  input: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> }
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export interface Coords {
  latitude: number;
  longitude: number;
}

/** What a PIN code tells us: one city and state, and the localities inside it. */
export interface PincodePlace {
  pincode: string;
  city: string;
  state: string;
  /** Localities in this PIN, for the "Area, street" field to offer. */
  areas: string[];
}

/**
 * The two services this calls, in env so neither host is welded into the code.
 *
 * `NEXT_PUBLIC_` because this runs in the buyer's browser — which is also why
 * neither takes a key. Both default to what they have always been, so leaving
 * them unset changes nothing. Nominatim in particular asks that heavy users run
 * their own mirror, and that is the change this makes possible.
 */
/**
 * A configured base URL, ready for a path or a query to be appended.
 *
 * The trailing slash goes because both calls below add their own separator: a
 * value written as ".../pincode/" would ask for "//560001", which India Post
 * answers with a 404. Whoever sets the variable should not have to know that.
 */
function base(configured: string | undefined, fallback: string): string {
  return (configured?.trim() || fallback).replace(/\/+$/, "");
}

const PINCODE_API = base(
  process.env.NEXT_PUBLIC_POSTAL_PINCODE_API_URL,
  "https://api.postalpincode.in/pincode"
);
const REVERSE_GEOCODE_API = base(
  process.env.NEXT_PUBLIC_REVERSE_GEOCODE_API_URL,
  "https://nominatim.openstreetmap.org/reverse"
);

/** Lookups are a convenience; nobody should wait long for one. */
const TIMEOUT_MS = 8000;

function timeout(): AbortSignal | undefined {
  // Older runtimes (and jsdom) may not have it; the request simply runs uncapped.
  return typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
    ? AbortSignal.timeout(TIMEOUT_MS)
    : undefined;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * The city, state and localities behind a six-digit PIN code.
 *
 * India Post returns one entry per post office in the PIN, which is exactly the
 * list of localities a buyer picks their area from.
 */
export async function lookupPincode(
  pincode: string,
  fetchImpl: FetchLike = fetch as unknown as FetchLike
): Promise<PincodePlace | null> {
  const pin = pincode.trim();
  if (!/^[1-9][0-9]{5}$/.test(pin)) return null;

  try {
    const response = await fetchImpl(`${PINCODE_API}/${pin}`, {
      signal: timeout(),
    });
    if (!response.ok) return null;

    const body = (await response.json()) as unknown;
    const first = Array.isArray(body) ? (body[0] as Record<string, unknown>) : null;
    const offices = first && Array.isArray(first.PostOffice) ? first.PostOffice : [];
    if (offices.length === 0) return null;

    const head = offices[0] as Record<string, unknown>;
    // District is the city on this dataset; Block and Division are administrative.
    const city = text(head.District) || text(head.Division) || text(head.Region);
    const state = text(head.State);
    if (!city || !state) return null;

    const areas = [
      ...new Set(
        offices
          .map((office) => text((office as Record<string, unknown>).Name))
          .filter(Boolean)
      ),
    ].sort((a, b) => a.localeCompare(b));

    return { pincode: pin, city, state, areas };
  } catch {
    return null;
  }
}

/** Where the browser says the device is. Rejects with something worth showing. */
export function currentPosition(): Promise<Coords> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("This browser cannot share your location"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }),
      (error) => {
        // The three cases a buyer can act on, said the way they happened.
        reject(
          new Error(
            error.code === error.PERMISSION_DENIED
              ? "Location is blocked for this site — allow it, or type the address"
              : error.code === error.TIMEOUT
                ? "Finding your location took too long"
                : "Your location is not available right now"
          )
        );
      },
      { enableHighAccuracy: true, timeout: TIMEOUT_MS, maximumAge: 60_000 }
    );
  });
}

/**
 * A street address from a pair of coordinates, as much of it as OpenStreetMap
 * knows. Nothing is invented: a field it has no answer for is left alone so
 * whatever the buyer already typed survives.
 */
export async function reverseGeocode(
  { latitude, longitude }: Coords,
  fetchImpl: FetchLike = fetch as unknown as FetchLike
): Promise<Partial<AddressDraft> | null> {
  const query = new URLSearchParams({
    format: "jsonv2",
    lat: String(latitude),
    lon: String(longitude),
    zoom: "18",
    addressdetails: "1",
  });

  try {
    const response = await fetchImpl(
      `${REVERSE_GEOCODE_API}?${query.toString()}`,
      { signal: timeout(), headers: { Accept: "application/json" } }
    );
    if (!response.ok) return null;

    const body = (await response.json()) as Record<string, unknown>;
    const parts = (body.address ?? {}) as Record<string, unknown>;

    // A locality goes by a different key in every country and half the cities.
    const area = [text(parts.road), text(parts.neighbourhood) || text(parts.suburb)]
      .filter(Boolean)
      .join(", ");
    const city =
      text(parts.city) ||
      text(parts.town) ||
      text(parts.village) ||
      text(parts.state_district) ||
      text(parts.county);

    const draft: Partial<AddressDraft> = {};
    if (area) draft.line2 = area;
    if (city) draft.city = city;
    if (text(parts.state)) draft.state = text(parts.state);
    if (/^[1-9][0-9]{5}$/.test(text(parts.postcode))) {
      draft.pincode = text(parts.postcode);
    }
    if (text(parts.amenity)) draft.landmark = text(parts.amenity);

    return Object.keys(draft).length > 0 ? draft : null;
  } catch {
    return null;
  }
}

/**
 * The whole "use my location" step: ask the browser, turn the coordinates into
 * an address, then let India Post correct the city and state, which it knows
 * better than a map does.
 */
export async function locateAddress(
  fetchImpl: FetchLike = fetch as unknown as FetchLike
): Promise<Partial<AddressDraft>> {
  const coords = await currentPosition();
  const mapped = (await reverseGeocode(coords, fetchImpl)) ?? {};
  if (!mapped.pincode) return mapped;

  const place = await lookupPincode(mapped.pincode, fetchImpl);
  return place ? { ...mapped, city: place.city, state: place.state } : mapped;
}
