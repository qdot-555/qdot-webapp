"use client";

import Link from "next/link";
import type { useRouter } from "next/navigation";
import { FileCode, FileSpreadsheet, FileText, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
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
import type { BillingDocType, BillingDocumentSummary } from "@/lib/billing/types";
import { useDownloadPdf, useDuplicateDocument, useExportDocument, useIsDocumentDownloading } from "./hooks";

/** A list row's "more" menu: open, edit, download, GST exports, duplicate, edit date. */
export function DocumentRowActions({
  d,
  base,
  label,
  type,
  canEdit,
  duplicate,
  router,
  setEditingDateDoc,
  downloadPdf,
  exportDoc,
}: {
  d: BillingDocumentSummary;
  base: string;
  label: string;
  type: BillingDocType;
  canEdit: boolean;
  duplicate: ReturnType<typeof useDuplicateDocument>;
  router: ReturnType<typeof useRouter>;
  setEditingDateDoc: (doc: BillingDocumentSummary) => void;
  downloadPdf: ReturnType<typeof useDownloadPdf>;
  exportDoc: ReturnType<typeof useExportDocument>;
}) {
  const isDownloading = useIsDocumentDownloading(d.id);
  const draft = d.status === "draft";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="More actions"
          aria-busy={isDownloading}
          className="relative"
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
          <Link href={`${base}/${d.id}`}>Open</Link>
        </DropdownMenuItem>
        {canEdit && (draft || ["active", "open", "declined", "delivered"].includes(d.status)) && (
          <DropdownMenuItem asChild>
            <Link href={`${base}/${d.id}/edit`}>Edit</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          disabled={isDownloading}
          onClick={() =>
            downloadPdf.mutate({
              doc: d,
              copies: type === "delivery_challan" && !draft ? ["original", "transport", "supplier"] : ["original"],
            })
          }
        >
          <FileText className="mr-2 h-4 w-4 text-muted-foreground" />
          Download PDF
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`${base}/${d.id}?print=1`}>Print preview</Link>
        </DropdownMenuItem>
        {type !== "quotation" && type !== "delivery_challan" && d.status !== "draft" && (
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
        {(canEdit && (type === "invoice" || type === "quotation" || type === "delivery_challan")) ||
        (canEdit && d.status !== "cancelled") ? (
          <DropdownMenuSeparator />
        ) : null}
        {canEdit && (type === "invoice" || type === "quotation" || type === "delivery_challan") && (
          <DropdownMenuItem
            disabled={duplicate.isPending}
            onClick={() =>
              duplicate.mutate(d.id, {
                onSuccess: (res) => {
                  toast.success(
                    res.number
                      ? `${label} duplicated as ${res.number}`
                      : `${label} duplicated`
                  );
                  router.push(`${base}/${res.id}`);
                },
              })
            }
          >
            Duplicate
          </DropdownMenuItem>
        )}
        {canEdit && d.status !== "cancelled" && (
          <DropdownMenuItem onClick={() => setEditingDateDoc(d)}>
            Edit date
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
