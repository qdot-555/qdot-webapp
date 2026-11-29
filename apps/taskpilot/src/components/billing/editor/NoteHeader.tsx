"use client";

import Link from "next/link";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format-currency";
import { formatPaise } from "@/lib/billing/calc";
import type { BillingDocument } from "@/lib/billing/types";
import { formatDate } from "../format";

/**
 * On a credit or debit note: the invoice it adjusts, whose buyer, place of
 * supply and tax it follows, and why it is raised.
 */
export function NoteHeader({
  invoice,
  credit,
  roomPaise,
  reason,
  onReason,
}: {
  invoice: BillingDocument;
  credit: boolean;
  /** What a credit note may still take off the invoice. */
  roomPaise: number;
  reason: string;
  onReason: (v: string) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="rounded-lg bg-muted/40 p-3 text-sm">
        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Against invoice</div>
        <Link href={`/billing/invoices/${invoice.id}`} className="font-medium text-primary hover:underline">
          {invoice.number}
        </Link>{" "}
        <span className="text-muted-foreground">dated {formatDate(invoice.issueDate)}</span>
        <div className="mt-2 font-medium">{invoice.customer.name}</div>
        {invoice.customer.gstin && <div className="text-xs text-muted-foreground">GSTIN: {invoice.customer.gstin}</div>}
        <div className="mt-2 text-xs text-muted-foreground">
          Invoice total {formatCurrency(invoice.total, invoice.currency)}.{" "}
          {credit && <>Up to {formatCurrency(formatPaise(Math.max(roomPaise, 0)), invoice.currency)} can still be credited.</>}
        </div>
        <div className="mt-1 text-xs text-muted-foreground">
          The buyer, place of supply and tax follow the invoice.
        </div>
      </div>
      <label className="block text-sm font-medium">
        Reason
        <Input
          className="mt-1"
          maxLength={200}
          placeholder={credit ? "e.g. Goods returned" : "e.g. Price revised upward"}
          value={reason}
          onChange={(e) => onReason(e.target.value)}
        />
      </label>
    </div>
  );
}
