"use client";

import Link from "next/link";
import { Eye, FileCode, FileSpreadsheet, FileText, IndianRupee, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format-currency";
import {
  DOC_TYPE_BASE,
  balanceDue,
  paymentStatus,
  type BillingDocumentSummary,
} from "@/lib/billing/types";
import { StatusBadge } from "./StatusBadge";
import { formatDate } from "./format";
import { useDownloadPdf, useExportDocument, useIsDocumentDownloading } from "./hooks";

const BALANCE_TONE: Record<string, string> = {
  overdue: "text-red-600 dark:text-red-400",
  partial: "text-blue-600 dark:text-blue-400",
  unpaid: "text-amber-600 dark:text-amber-400",
  paid: "text-emerald-600 dark:text-emerald-400",
};

/** Rows of invoices or quotations, each linking to its detail page. */
export function DocumentTable({
  documents,
  canRecord,
  onRecord,
  onPreview,
}: {
  documents: BillingDocumentSummary[];
  canRecord?: boolean;
  onRecord?: (doc: BillingDocumentSummary) => void;
  onPreview?: (doc: BillingDocumentSummary) => void;
}) {
  const isInvoice = documents[0]?.docType !== "quotation";
  const withActions = isInvoice && (!!onRecord || !!onPreview);
  const downloadPdf = useDownloadPdf();
  const exportDoc = useExportDocument();

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className="px-4 py-2.5 font-medium">Number</th>
            <th className="px-4 py-2.5 font-medium">Customer</th>
            <th className="px-4 py-2.5 font-medium">Date</th>
            <th className="px-4 py-2.5 font-medium">{isInvoice ? "Due" : "Valid till"}</th>
            <th className="px-4 py-2.5 text-right font-medium">Amount</th>
            {isInvoice && <th className="px-4 py-2.5 text-right font-medium">Balance</th>}
            <th className="px-4 py-2.5 text-center font-medium">Status</th>
            {withActions && <th className="px-4 py-2.5 text-center font-medium">Actions</th>}
          </tr>
        </thead>
        <tbody className="divide-y">
          {documents.map((d) => {
            const draft = d.status === "draft";
            const status = d.docType === "invoice" ? paymentStatus(d) : d.status;
            const due = balanceDue(d);
            const payable = canRecord && d.status === "active" && Number(due) > 0;
            const overdue = status === "overdue";
            return (
              <tr key={d.id} className="hover:bg-muted/40">
                <td className="px-4 py-3 font-medium">
                  <Link href={`${DOC_TYPE_BASE[d.docType]}/${d.id}`} className="text-primary hover:underline">
                    {draft ? "Draft" : d.number}
                  </Link>
                </td>
                <td className="max-w-[16rem] px-4 py-3">
                  <div className="truncate font-medium">{d.customer?.name}</div>
                  {(d.customer?.phone || d.customer?.gstin) && (
                    <div className="truncate text-[11px] text-muted-foreground">
                      {d.customer.gstin ? `GSTIN: ${d.customer.gstin}` : d.customer.phone}
                    </div>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">{formatDate(d.issueDate)}</td>
                <td
                  className={cn(
                    "whitespace-nowrap px-4 py-3 tabular-nums",
                    overdue ? "text-red-600 dark:text-red-400" : "text-muted-foreground"
                  )}
                >
                  {formatDate(d.dueDate)}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums">
                  {formatCurrency(d.total, d.currency)}
                </td>
                {isInvoice && (
                  <td
                    className={cn(
                      "whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums",
                      d.status === "cancelled" || draft ? "text-muted-foreground" : BALANCE_TONE[status]
                    )}
                  >
                    {d.status === "cancelled" || draft ? "—" : formatCurrency(due, d.currency)}
                  </td>
                )}
                <td className="px-4 py-3 text-center">
                  <StatusBadge doc={d} />
                </td>
                {withActions && (
                  <td className="px-2 py-2">
                    <div className="flex items-center justify-center gap-1">
                      {payable && onRecord ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => onRecord(d)}
                        >
                          <IndianRupee className="mr-1 h-3.5 w-3.5 text-emerald-600" />
                          Record
                        </Button>
                      ) : (
                        <span className="px-2 text-[11px] text-muted-foreground">{status === "paid" ? "Cleared" : ""}</span>
                      )}
                      {onPreview && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          aria-label={`Preview ${draft ? "draft" : d.number}`}
                          onClick={() => onPreview(d)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      )}
                      <DocumentTableRowActions
                        d={d}
                        downloadPdf={downloadPdf}
                        exportDoc={exportDoc}
                      />
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function DocumentTableRowActions({
  d,
  downloadPdf,
  exportDoc,
}: {
  d: BillingDocumentSummary;
  downloadPdf: ReturnType<typeof useDownloadPdf>;
  exportDoc: ReturnType<typeof useExportDocument>;
}) {
  const isDownloading = useIsDocumentDownloading(d.id);
  const draft = d.status === "draft";
  const isGstExportable = !draft && d.docType !== "quotation";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 relative"
          aria-label="More actions"
          aria-busy={isDownloading}
        >
          {isDownloading ? (
            <LoadingSpinner size="sm" className="text-primary" />
          ) : (
            <MoreHorizontal className="h-4 w-4" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem asChild>
          <Link href={`${DOC_TYPE_BASE[d.docType]}/${d.id}`}>Open</Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={isDownloading}
          onClick={() => downloadPdf.mutate({ doc: d, copies: ["original"] })}
        >
          <FileText className="mr-2 h-4 w-4 text-muted-foreground" />
          Download PDF
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`${DOC_TYPE_BASE[d.docType]}/${d.id}?print=1`}>Print preview</Link>
        </DropdownMenuItem>
        {isGstExportable && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">
              GST Compliance & Exports
            </DropdownMenuLabel>
            <DropdownMenuItem
              disabled={isDownloading}
              onClick={() => exportDoc.mutate({ doc: d, format: "excel" })}
            >
              <FileSpreadsheet className="mr-2 h-4 w-4 text-emerald-600" />
              Download GST Excel (.xlsx)
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isDownloading}
              onClick={() => exportDoc.mutate({ doc: d, format: "json", kind: "einvoice" })}
            >
              <FileCode className="mr-2 h-4 w-4 text-blue-600" />
              Download e-Invoice JSON
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isDownloading}
              onClick={() => exportDoc.mutate({ doc: d, format: "json", kind: "gstr1" })}
            >
              <FileCode className="mr-2 h-4 w-4 text-amber-600" />
              Download GSTR-1 JSON
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isDownloading}
              onClick={() => exportDoc.mutate({ doc: d, format: "xml" })}
            >
              <FileCode className="mr-2 h-4 w-4 text-purple-600" />
              Download GST XML
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
