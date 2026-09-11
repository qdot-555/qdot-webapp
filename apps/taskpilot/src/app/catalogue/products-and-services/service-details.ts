import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

/**
 * What a service says about itself beyond its price.
 *
 * A product is understood from a picture and an amount. A service is not: the
 * questions a buyer has are how long it takes, whether someone comes to them,
 * what the price covers and when it can be booked. All of that is the seller's
 * own answer, typed into the item — nothing here is inferred or filled in for
 * them, so a blank field stays blank rather than being guessed at.
 *
 * Kept here, next to the catalogue, because both sides read it: the seller's
 * form writes these fields and the shop shows them.
 */

/** Where the work happens, and how each choice reads to a buyer. */
export const SERVICE_LOCATIONS = [
  {
    value: "at-customer",
    /** On the seller's form, where "you" is the seller. */
    sellerLabel: "At the customer's place",
    /** In the shop, where "you" is the buyer. */
    buyerLabel: "At your place",
  },
  {
    value: "at-provider",
    sellerLabel: "At our place",
    buyerLabel: "At the seller's place",
  },
  {
    value: "remote",
    sellerLabel: "Online",
    buyerLabel: "Online",
  },
] as const;

export type ServiceLocation = (typeof SERVICE_LOCATIONS)[number]["value"];

/** Whether this item is a service. Records saved before the field default to product. */
export function isService(record: GoodsServiceRecord): boolean {
  return record.type === "service";
}

/** How the item's location reads to a buyer. Null when the seller did not say. */
export function serviceLocationLabel(
  record: GoodsServiceRecord,
  audience: "buyer" | "seller" = "buyer"
): string | null {
  if (!isService(record)) return null;
  const match = SERVICE_LOCATIONS.find((l) => l.value === record.serviceLocation);
  if (!match) return null;
  return audience === "buyer" ? match.buyerLabel : match.sellerLabel;
}

/**
 * Minutes as a person would say them: "45 min", "1 hr", "1 hr 30 min".
 *
 * Null on anything that is not a positive whole number of minutes, so a field
 * left blank — or one holding junk from an older record — shows nothing rather
 * than "0 min", which would read as a service that takes no time.
 */
export function formatServiceDuration(minutes: string | undefined): string | null {
  if (!minutes || !/^[0-9]+$/.test(minutes)) return null;

  const total = Number(minutes);
  if (total <= 0) return null;

  const hours = Math.floor(total / 60);
  const rest = total % 60;

  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} hr`;
  return `${hours} hr ${rest} min`;
}

/**
 * How long this item takes, if it is a service the seller has timed.
 *
 * Guarded on the type rather than on the field alone, because a seller who fills
 * the service section in and then switches the item back to a product leaves the
 * answers behind on the record. None of them belong on a product's listing.
 */
export function serviceDurationLabel(record: GoodsServiceRecord): string | null {
  if (!isService(record)) return null;
  return formatServiceDuration(record.serviceDuration);
}

/**
 * What the price covers, as a list.
 *
 * The seller types one per line, which is easier than a repeating field and is
 * how they would write it out anyway. Blank lines are dropped so a stray return
 * does not become an empty bullet.
 */
export function serviceIncludesList(text: string | undefined): string[] {
  if (!text) return [];
  return text
    .split("\n")
    .map((line) => line.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);
}

/** Whether the seller filled in anything worth giving a section of its own to. */
export function hasServiceDetails(record: GoodsServiceRecord): boolean {
  if (!isService(record)) return false;
  return (
    !!serviceDurationLabel(record) ||
    !!serviceLocationLabel(record) ||
    serviceIncludesList(record.serviceIncludes).length > 0 ||
    !!record.serviceArea?.trim() ||
    !!record.serviceAvailability?.trim() ||
    !!record.serviceCancellation?.trim()
  );
}
