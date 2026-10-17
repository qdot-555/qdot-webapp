"use client";

import type { PartySnapshot } from "@/lib/billing/types";

const boxClass = "rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground";

/** The picked customer as it will print. */
export function CustomerSummary({
  customer,
}: {
  customer: {
    companyName?: string | null;
    customerName: string;
    companyAddress?: string | null;
    phoneNumber?: string | null;
    email?: string | null;
    gstin?: string | null;
  };
}) {
  return (
    <div className={boxClass}>
      <div className="font-medium text-foreground">{customer.companyName || customer.customerName}</div>
      {customer.companyAddress && <div className="whitespace-pre-line">{customer.companyAddress}</div>}
      <div>{[customer.phoneNumber, customer.email].filter(Boolean).join(" · ")}</div>
      <div>GSTIN: {customer.gstin || "Unregistered"}</div>
    </div>
  );
}

/** A shop order's buyer, billed without a customer record until one is picked. */
export function BuyerSummary({ buyer }: { buyer: PartySnapshot }) {
  return (
    <div className={boxClass}>
      <div className="font-medium text-foreground">{buyer.name}</div>
      {buyer.address && <div className="whitespace-pre-line">{buyer.address}</div>}
      {buyer.phone && <div>{buyer.phone}</div>}
      <div className="mt-1">
        Billed to this buyer as a consumer, without a GSTIN. Pick a customer above if they are registered.
      </div>
    </div>
  );
}
