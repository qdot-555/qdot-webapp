/**
 * Where the buyer is shopping from.
 *
 * A shop asks this before anything is in the cart because it changes what can be
 * said about an order. Here it does two honest things: it is printed in the bar
 * so a buyer can see where their order is headed, and it fills the PIN, city and
 * state in at the checkout so the address is a line or two rather than a form.
 *
 * It is not used to promise a delivery date per area — there is no courier
 * behind this shop to promise one — and it is not a substitute for the full
 * address, which is still typed once and then saved.
 *
 * Pure, so the bar, the dialog, the checkout and the tests agree.
 */

/** As much of a place as a PIN code tells us. */
export interface DeliveryLocation {
  pincode: string;
  city: string;
  state: string;
}

const PINCODE = /^[1-9][0-9]{5}$/;

export function isPincode(value: string): boolean {
  return PINCODE.test(value.trim());
}

/** A stored location, or null for anything that is not one. */
export function parseLocation(raw: unknown): DeliveryLocation | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const pincode = typeof row.pincode === "string" ? row.pincode.trim() : "";
  const city = typeof row.city === "string" ? row.city.trim() : "";
  const state = typeof row.state === "string" ? row.state.trim() : "";
  if (!isPincode(pincode) || !city) return null;
  return { pincode, city, state };
}

/**
 * The one line a shop prints in its bar: "Bengaluru 560068".
 *
 * The state is left out on purpose — the PIN already pins it down, and the bar
 * has a line's worth of room.
 */
export function locationSummary(location: DeliveryLocation): string {
  return `${location.city} ${location.pincode}`.trim();
}
