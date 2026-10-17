"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency } from "@/lib/format-currency";
import { DOC_TYPE_BASE, DOC_TYPE_LABEL } from "@/lib/billing/types";
import { DocumentEditor } from "./DocumentEditor";
import { formatDate } from "./format";
import { useBillingDocument, useBillingDocuments } from "./hooks";

type NoteType = "credit_note" | "debit_note";

/** A new credit or debit note: against the invoice in `?invoice=`, or pick one first. */
export function NewNote({ type }: { type: NoteType }) {
  const params = useSearchParams();
  const invoiceId = params.get("invoice") ?? undefined;
  const { data: invoice, isLoading, error } = useBillingDocument(invoiceId);

  if (!invoiceId) return <InvoiceChooser type={type} />;
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoadingSpinner size="sm" /> Loading…
      </div>
    );
  }
  const problem =
    error || !invoice || invoice.docType !== "invoice"
      ? "That invoice was not found."
      : invoice.status !== "active"
        ? invoice.status === "draft"
          ? "Issue the invoice before raising a note against it."
          : `${invoice.number} is cancelled, so no note can be raised against it.`
        : null;
  if (problem || !invoice) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-destructive">{problem}</p>
        <Link href={DOC_TYPE_BASE[type] + "/new"} className="text-sm text-primary underline">
          Pick another invoice
        </Link>
      </div>
    );
  }
  return <DocumentEditor key={invoice.id} type={type} against={invoice} />;
}

function InvoiceChooser({ type }: { type: NoteType }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const { data, isLoading } = useBillingDocuments("invoice", { q: q.trim() || undefined, fy: "" });
  const invoices = (data?.documents ?? []).filter((d) => d.status === "active");
  const label = DOC_TYPE_LABEL[type].toLowerCase();

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Create {label}</h2>
        <p className="text-sm text-muted-foreground">
          A {label} is raised against one issued invoice. Pick the invoice it adjusts.
        </p>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-8"
          aria-label="Search invoices"
          placeholder="Search by number, customer, phone, GSTIN…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {isLoading ? (
        <Skeleton className="h-48 rounded-xl" />
      ) : invoices.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No issued invoices{q ? " match" : " yet"}.
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {invoices.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-muted/40"
                onClick={() => router.replace(`${DOC_TYPE_BASE[type]}/new?invoice=${d.id}`)}
              >
                <span>
                  <span className="font-medium">{d.number}</span>
                  <span className="ml-2 text-muted-foreground">{d.customer?.name}</span>
                </span>
                <span className="text-right">
                  <span className="tabular-nums">{formatCurrency(d.total)}</span>
                  <span className="block text-xs text-muted-foreground">{formatDate(d.issueDate)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
