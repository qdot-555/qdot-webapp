"use client";

import Link from "next/link";
import { formatCurrency } from "@/lib/format-currency";
import { toPaise } from "@/lib/billing/calc";
import { eInvoiceMessage, type BillingRegistration } from "@/lib/billing/registrations";

export const warningClass =
  "rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200";

/** Where a draft opened from a shop order came from, and whether its total still matches the order. */
export function OrderNotice({ order, total }: { order: { id: string; total: string }; total: string }) {
  const differs = toPaise(order.total) !== toPaise(total);
  return (
    <div className={differs ? warningClass : "rounded-lg border bg-muted/40 px-4 py-3 text-sm"}>
      Opened from shop order{" "}
      <Link href={`/marketplace/shop/orders/${encodeURIComponent(order.id)}`} className="underline">
        {order.id}
      </Link>
      .{" "}
      {differs ? (
        <>
          The order came to {formatCurrency(order.total)}. Worked out from your catalogue rates and the place of
          supply, this invoice comes to <strong>{formatCurrency(total)}</strong>, and that is the amount it posts.
          Check it before you issue.
        </>
      ) : (
        <>Its total matches the order, {formatCurrency(total)}.</>
      )}
    </div>
  );
}

/** What stops a document from being issued as it stands; each shows only when it applies. */
export function IssueWarnings({
  label,
  missingSellerState,
  eInvoiceRegistration,
  supplyProblem,
}: {
  label: string;
  missingSellerState: boolean;
  eInvoiceRegistration: BillingRegistration | null;
  supplyProblem: string | null;
}) {
  return (
    <>
      {missingSellerState && (
        <div className={warningClass}>
          Your GST state is not set. You can save a draft, but it must be set before the {label.toLowerCase()} can be
          issued, so the right tax (CGST + SGST or IGST) is charged. Add your GSTIN in{" "}
          <Link href="/settings/organization" className="underline">
            the company profile
          </Link>{" "}
          or pick the state in{" "}
          <Link href="/billing/settings" className="underline">
            billing settings
          </Link>
          .
        </div>
      )}
      {eInvoiceRegistration && <div className={warningClass}>{eInvoiceMessage(eInvoiceRegistration)}</div>}
      {supplyProblem && <div className={warningClass}>{supplyProblem}</div>}
    </>
  );
}
