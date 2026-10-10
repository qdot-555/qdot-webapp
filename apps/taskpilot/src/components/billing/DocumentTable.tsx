"use client";

import Link from "next/link";
import { formatCurrency } from "@/lib/format-currency";
import { balanceDue, type BillingDocumentSummary } from "@/lib/billing/types";
import { StatusBadge } from "./StatusBadge";
import { formatDate } from "./format";

/** Rows of invoices or quotations, each linking to its detail page. */
export function DocumentTable({ documents }: { documents: BillingDocumentSummary[] }) {
  const isInvoice = documents[0]?.docType !== "quotation";
  const base = isInvoice ? "/billing/invoices" : "/billing/quotations";

  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-4 py-2.5 font-medium">Number</th>
            <th className="px-4 py-2.5 font-medium">Customer</th>
            <th className="px-4 py-2.5 font-medium">Date</th>
            <th className="px-4 py-2.5 font-medium">{isInvoice ? "Due" : "Valid till"}</th>
            <th className="px-4 py-2.5 text-right font-medium">Amount</th>
            {isInvoice && <th className="px-4 py-2.5 text-right font-medium">Balance</th>}
            <th className="px-4 py-2.5 font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {documents.map((d) => {
            // A draft has a placeholder number and owes nothing until it is issued.
            const draft = d.status === "draft";
            return (
            <tr key={d.id} className="hover:bg-muted/30">
              <td className="px-4 py-2.5 font-medium">
                <Link href={`${base}/${d.id}`} className="text-primary hover:underline">
                  {draft ? "Draft" : d.number}
                </Link>
              </td>
              <td className="max-w-[16rem] px-4 py-2.5">
                <div className="truncate">{d.customer?.name}</div>
                {d.customer?.gstin && (
                  <div className="truncate text-xs text-muted-foreground">{d.customer.gstin}</div>
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5">{formatDate(d.issueDate)}</td>
              <td className="whitespace-nowrap px-4 py-2.5">{formatDate(d.dueDate)}</td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                {formatCurrency(d.total)}
              </td>
              {isInvoice && (
                <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                  {d.status === "cancelled" || draft ? "—" : formatCurrency(balanceDue(d))}
                </td>
              )}
              <td className="px-4 py-2.5">
                <StatusBadge doc={d} />
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
