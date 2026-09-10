/**
 * A delivery address, and what makes one usable.
 *
 * Shaped for India, because that is where the prices, the GST rates and the HSN
 * codes in this catalogue come from: a six-digit PIN code, a ten-digit mobile
 * number, and the house/area split every courier here expects.
 *
 * No React and no storage, so the form, the checkout and the tests all agree on
 * what a valid address is.
 */

/** States and union territories, as a courier form lists them. */
export const INDIAN_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
] as const;

/** Where the order goes, and who to call when the courier is outside. */
export interface DeliveryAddress {
  id: string;
  /** Who is receiving it — not necessarily the account holder. */
  name: string;
  /** Ten digits, no country code; that is what a delivery agent dials. */
  phone: string;
  pincode: string;
  /** Flat, house number, building, company. */
  line1: string;
  /** Area, street, sector, village. */
  line2: string;
  landmark: string;
  city: string;
  state: string;
  /** Home addresses take evening deliveries, offices do not. */
  kind: "home" | "work";
  createdAt: string;
}

/** The fields a person fills; the rest is added when it is saved. */
export type AddressDraft = Omit<DeliveryAddress, "id" | "createdAt">;

export const EMPTY_ADDRESS: AddressDraft = {
  name: "",
  phone: "",
  pincode: "",
  line1: "",
  line2: "",
  landmark: "",
  city: "",
  state: "",
  kind: "home",
};

/** Ten digits starting 6–9, which is every Indian mobile series in use. */
const PHONE = /^[6-9][0-9]{9}$/;
const PINCODE = /^[1-9][0-9]{5}$/;

export type AddressField = keyof AddressDraft;

/** Only the digits, so a number pasted as "+91 98765 43210" still works. */
export function digitsOnly(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

/**
 * A phone number as typed, cleaned up: the country code and any spacing a
 * contacts app added are dropped, since only the ten digits are dialled.
 */
export function normalizePhone(value: string): string {
  const digits = digitsOnly(value);
  // Anything longer than ten digits was stored with a prefix — "0", "91", "+91",
  // or all three — and the ten that get dialled are the ones at the end.
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/**
 * What is wrong with this address, field by field, so the form can say it beside
 * the field rather than in one lump at the top. An empty object means it is good
 * to send.
 */
export function addressErrors(draft: AddressDraft): Partial<Record<AddressField, string>> {
  const errors: Partial<Record<AddressField, string>> = {};

  if (draft.name.trim().length < 3) {
    errors.name = "Enter the full name of whoever is receiving this";
  }
  if (!PHONE.test(normalizePhone(draft.phone))) {
    errors.phone = "Enter a 10-digit mobile number";
  }
  if (!PINCODE.test(draft.pincode.trim())) {
    errors.pincode = "Enter a 6-digit PIN code";
  }
  if (!draft.line1.trim()) {
    errors.line1 = "Flat, house or building is needed to find the door";
  }
  if (!draft.line2.trim()) {
    errors.line2 = "Area or street is needed";
  }
  if (!draft.city.trim()) errors.city = "Enter the city or town";
  if (!draft.state.trim()) errors.state = "Choose the state";

  return errors;
}

export function isDeliverable(draft: AddressDraft): boolean {
  return Object.keys(addressErrors(draft)).length === 0;
}

/** The address as a courier would read it, one line per line of the label. */
export function addressLines(address: AddressDraft): string[] {
  return [
    address.name.trim(),
    address.line1.trim(),
    address.line2.trim(),
    address.landmark.trim() ? `Near ${address.landmark.trim()}` : "",
    `${address.city.trim()}, ${address.state.trim()} ${address.pincode.trim()}`.trim(),
    `Phone: ${normalizePhone(address.phone)}`,
  ].filter(Boolean);
}

/** One line, for a summary that has no room for six. */
export function addressOneLine(address: AddressDraft): string {
  return [
    address.line1.trim(),
    address.line2.trim(),
    address.city.trim(),
    `${address.state.trim()} ${address.pincode.trim()}`.trim(),
  ]
    .filter(Boolean)
    .join(", ");
}
