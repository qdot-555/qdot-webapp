/**
 * An order: the cart, the address and the payment choice, frozen at the moment
 * it was placed.
 *
 * Frozen is the important part. The catalogue it came from is editable — a price
 * can change, an item can be deleted — and an order has to keep saying what was
 * actually agreed. So the lines are copied out with their names and amounts
 * rather than held as item ids to look up later.
 *
 * No React and no storage here; `orders-store.ts` keeps them.
 */

import type { CartLine } from "./cart-math";
import type { DeliveryAddress } from "./checkout/address";
import { paymentLabel, type PaymentChoice, type PaymentMethod } from "./payment";

// The methods themselves, and what may honestly be kept about each, live in
// `payment.ts`. They are re-exported here because an order is where most callers
// meet them.
export {
  PAYMENT_OPTIONS,
  paymentLabel,
  paymentSummary,
  type PaymentChoice,
  type PaymentMethod,
  type PaymentOption,
} from "./payment";

/** One line as it was bought: the name and the money, not a reference. */
export interface OrderLine {
  itemId: string;
  item: string;
  quantity: number;
  unitCode: string;
  unitTotal: number;
  taxable: number;
  tax: number;
  total: number;
}

/**
 * What the order comes to. There is no `saved` here: a seller's discount comes off
 * the invoice they raise rather than off these lines, so any saving totalled up on
 * an order would be one the buyer was never given.
 */
export interface OrderTotals {
  items: number;
  units: number;
  taxable: number;
  tax: number;
  total: number;
}

/**
 * Where an order stands. There is no warehouse behind this shop, so there is no
 * "shipped" and no "delivered" to claim — only what the buyer did: placed it, or
 * called it off.
 */
export type OrderStatus = "placed" | "cancelled";

export interface Order {
  id: string;
  placedAt: string;
  lines: OrderLine[];
  totals: OrderTotals;
  /** A copy, so editing the saved address later does not rewrite history. */
  address: DeliveryAddress;
  /**
   * The method, its label, and the one line worth keeping about it — the UPI app,
   * the bank, or "Visa ending 1111". Never a card number; see `payment.ts`.
   */
  payment: { method: PaymentMethod; label: string; detail?: string };
  /** Absent on orders placed before cancelling existed. Those were placed. */
  status?: OrderStatus;
  cancelledAt?: string;
  /** Why, in the buyer's own words or from the short list they were offered. */
  cancelReason?: string;
}

/** An order's standing, reading an older order without a status as placed. */
export function orderStatus(order: Order): OrderStatus {
  return order.status === "cancelled" ? "cancelled" : "placed";
}

export function isCancelled(order: Order): boolean {
  return orderStatus(order) === "cancelled";
}

/**
 * Whether the buyer may still call it off.
 *
 * Any order that has not been cancelled already, because nothing has been
 * dispatched — there is no courier to catch. The moment a real fulfilment step
 * exists, this is the one place that has to learn about it.
 */
export function canCancel(order: Order): boolean {
  return !isCancelled(order);
}

/**
 * The reasons buyers actually give, offered as a short list so the seller gets
 * something they can act on instead of a blank box nobody fills in. The last one
 * is there because the list is never complete.
 */
export const CANCEL_REASONS = [
  "Ordered by mistake",
  "Found it cheaper elsewhere",
  "No longer needed",
  "Delivery is taking too long",
  "Wrong item or quantity",
  "Some other reason",
] as const;

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The cart turned into order lines and one set of totals. */
export function buildOrder(
  lines: CartLine[],
  address: DeliveryAddress,
  payment: PaymentChoice,
  stamp: { id: string; placedAt: string }
): Order {
  const orderLines: OrderLine[] = lines.map((line) => ({
    itemId: line.record.id,
    item: line.record.item,
    quantity: line.quantity,
    unitCode: line.record.primaryUnit?.trim() ?? "",
    unitTotal: line.unit.total,
    taxable: round(line.amounts.taxable),
    tax: round(line.amounts.tax),
    total: round(line.amounts.total),
  }));

  return {
    id: stamp.id,
    placedAt: stamp.placedAt,
    lines: orderLines,
    totals: {
      items: orderLines.length,
      units: orderLines.reduce((sum, line) => sum + line.quantity, 0),
      taxable: round(orderLines.reduce((sum, line) => sum + line.taxable, 0)),
      tax: round(orderLines.reduce((sum, line) => sum + line.tax, 0)),
      total: round(orderLines.reduce((sum, line) => sum + line.total, 0)),
    },
    address: { ...address },
    payment: {
      method: payment.method,
      label: paymentLabel(payment.method),
      // Left off entirely rather than stored empty, so an order either says
      // something about how it is paid for or says nothing.
      ...(payment.detail ? { detail: payment.detail } : {}),
    },
    status: "placed",
  };
}

/** Working days a courier is given before the buyer starts wondering. */
const DELIVERY_DAYS = 4;

/**
 * When it should arrive: four days on, said the way a delivery date is said.
 * Worked out from the order's own timestamp, so it reads the same next week.
 */
export function deliveryEstimate(placedAt: string, days = DELIVERY_DAYS): string {
  const at = new Date(placedAt);
  if (Number.isNaN(at.getTime())) return "";
  at.setDate(at.getDate() + days);
  // Named rather than left to the machine: the server and the browser resolve
  // "whatever the default is" differently — Node says "Wed, 9 Sept" where a
  // browser set to British English says "Wed 9 Sept" — and the two have to agree
  // or React throws the paint away and warns. This is an Indian shop, so en-IN
  // is both the right answer and the same answer in either place.
  return at.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/**
 * An order id a person can read out over the phone: the date it was placed and a
 * short tail, so two orders on one day are still told apart.
 */
export function orderId(placedAt: string, tail: string): string {
  const at = new Date(placedAt);
  const day = Number.isNaN(at.getTime())
    ? "00000000"
    : `${at.getFullYear()}${String(at.getMonth() + 1).padStart(2, "0")}${String(
        at.getDate()
      ).padStart(2, "0")}`;
  return `TP-${day}-${tail.toUpperCase()}`;
}

/** The order as text, for sending to the seller on whatever they already use. */
export function orderText(order: Order): string {
  const rupees = (value: number) => value.toFixed(2);
  return [
    `Order ${order.id}`,
    ...order.lines.map(
      (line) =>
        `${line.quantity} × ${line.item} @ ${rupees(line.unitTotal)} — ${rupees(line.total)}`
    ),
    `Taxable value: ${rupees(order.totals.taxable)}`,
    `Tax: ${rupees(order.totals.tax)}`,
    `Total: ${rupees(order.totals.total)}`,
    `Payment: ${paymentText(order)}`,
    ...(isCancelled(order)
      ? [`Cancelled${order.cancelReason ? `: ${order.cancelReason}` : ""}`]
      : []),
    "Deliver to:",
    ...addressBlock(order),
  ].join("\n");
}

/** "UPI (PhonePe)", or just "Cash on delivery" when there is nothing to add. */
function paymentText(order: Order): string {
  const { label, detail } = order.payment;
  return detail ? `${label} (${detail})` : label;
}

function addressBlock(order: Order): string[] {
  const { address } = order;
  return [
    address.name,
    address.line1,
    address.line2,
    address.landmark ? `Near ${address.landmark}` : "",
    `${address.city}, ${address.state} ${address.pincode}`,
    `Phone: ${address.phone}`,
  ]
    .filter(Boolean)
    .map((line) => `  ${line}`);
}
