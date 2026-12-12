"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Download,
  FileCode,
  FileSpreadsheet,
  FileText,
  Mail,
  MessageCircle,
  Pencil,
  Printer,
  Truck,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DOC_TYPE_BASE, DOC_TYPE_LABEL, balanceDue, canEditDocument, type BillingDocument } from "@/lib/billing/types";
import { PrintableDocument, copyLabelFor, printsCopies, type CopyKind } from "./PrintableDocument";
import { PrintPortal, emailLink, printAs, whatsappLink } from "./DocumentPrint";
import { useBillingDocument, useDownloadPdf, useExportDocument, useIsDocumentDownloading } from "./hooks";

const COPY_CHOICES: { kind: CopyKind; label: string; challanLabel: string }[] = [
  { kind: "original", label: "Customer", challanLabel: "Consignee" },
  { kind: "transport", label: "Transport", challanLabel: "Transporter" },
  { kind: "supplier", label: "Supplier", challanLabel: "Consigner" },
];

/** The copies a document prints by default: a challan is prepared in triplicate (Rule 55(2)). */
export function defaultCopies(docType: string): CopyKind[] {
  return docType === "delivery_challan" ? ["original", "transport", "supplier"] : ["original"];
}

/** Which copies to print, as checkboxes. At least one stays ticked. */
export function CopyChooser({
  copies,
  onChange,
  docType = "invoice",
}: {
  copies: CopyKind[];
  onChange: (copies: CopyKind[]) => void;
  docType?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {COPY_CHOICES.map((c) => (
        <label key={c.kind} className="flex items-center gap-1.5" title={copyLabelFor(docType, c.kind)}>
          <Checkbox
            checked={copies.includes(c.kind)}
            onCheckedChange={(v) => {
              const next = v === true ? [...copies, c.kind] : copies.filter((k) => k !== c.kind);
              // In the order they print, not the order they were ticked.
              if (next.length > 0) onChange(COPY_CHOICES.map((x) => x.kind).filter((k) => next.includes(k)));
            }}
          />
          {docType === "delivery_challan" ? c.challanLabel : c.label}
        </label>
      ))}
    </div>
  );
}

/** Email, WhatsApp, download and print for one document, in the copies chosen. */
export function ShareButtons({
  doc,
  copies,
  editHref,
  size = "sm",
}: {
  doc: BillingDocument;
  copies: CopyKind[];
  editHref?: string | null;
  size?: "sm" | "default";
}) {
  const due = balanceDue(doc);
  const draft = doc.status === "draft";
  const download = useDownloadPdf();
  const exportDoc = useExportDocument();
  const isDownloading = useIsDocumentDownloading(doc.id);
  const isBusy = isDownloading || download.isPending || exportDoc.isPending;
  const isGstExportable = !draft && doc.docType !== "quotation" && doc.docType !== "delivery_challan";
  return (
    <div className="flex flex-wrap gap-2">
      {editHref && (
        <Button variant="outline" size={size} asChild>
          <Link href={editHref}>
            <Pencil className="mr-1.5 h-4 w-4" /> Edit
          </Link>
        </Button>
      )}
      {!draft && (
        <>
          <Button variant="outline" size={size} asChild>
            <a href={emailLink(doc, due)}>
              <Mail className="mr-1.5 h-4 w-4" /> Email
            </a>
          </Button>
          <Button variant="outline" size={size} asChild>
            <a href={whatsappLink(doc, due)} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp
            </a>
          </Button>
        </>
      )}
      {isGstExportable ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size={size}
              disabled={isBusy}
              aria-busy={isBusy}
            >
              {isBusy ? (
                <LoadingSpinner size="sm" className="mr-1.5" />
              ) : (
                <Download className="mr-1.5 h-4 w-4" />
              )}
              {isBusy ? "Preparing…" : "Download"}
              <ChevronDown className="ml-1.5 h-3.5 w-3.5 opacity-70" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem
              disabled={isBusy}
              onClick={() => download.mutate({ doc, copies })}
            >
              <FileText className="mr-2 h-4 w-4 text-muted-foreground" />
              <div>
                <div className="font-medium">PDF Document</div>
                <div className="text-xs text-muted-foreground">Printable layout</div>
              </div>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              GST Portal & Compliance
            </DropdownMenuLabel>
            <DropdownMenuItem
              disabled={isBusy}
              onClick={() => exportDoc.mutate({ doc, format: "excel" })}
            >
              <FileSpreadsheet className="mr-2 h-4 w-4 text-emerald-600" />
              <div>
                <div className="font-medium">GST Excel (.xlsx)</div>
                <div className="text-xs text-muted-foreground">GSTR-1 Offline Tool format</div>
              </div>
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isBusy}
              onClick={() => exportDoc.mutate({ doc, format: "json", kind: "einvoice" })}
            >
              <FileCode className="mr-2 h-4 w-4 text-blue-600" />
              <div>
                <div className="font-medium">e-Invoice JSON (INV-01)</div>
                <div className="text-xs text-muted-foreground">IRP & GSP schema</div>
              </div>
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isBusy}
              onClick={() => exportDoc.mutate({ doc, format: "json", kind: "gstr1" })}
            >
              <FileCode className="mr-2 h-4 w-4 text-amber-600" />
              <div>
                <div className="font-medium">GSTR-1 JSON</div>
                <div className="text-xs text-muted-foreground">Portal return payload</div>
              </div>
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={isBusy}
              onClick={() => exportDoc.mutate({ doc, format: "xml" })}
            >
              <FileCode className="mr-2 h-4 w-4 text-purple-600" />
              <div>
                <div className="font-medium">GST Invoice XML</div>
                <div className="text-xs text-muted-foreground">INV-01 standard XML</div>
              </div>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <Button
          variant="outline"
          size={size}
          onClick={() => download.mutate({ doc, copies })}
          disabled={isBusy}
          aria-busy={isBusy}
        >
          {isBusy ? (
            <LoadingSpinner size="sm" className="mr-1.5" />
          ) : (
            <Download className="mr-1.5 h-4 w-4" />
          )}
          {isBusy ? "Preparing PDF…" : "Download"}
        </Button>
      )}
      <Button size={size} onClick={() => printAs(doc.number)}>
        <Printer className="mr-1.5 h-4 w-4" /> Print
      </Button>
    </div>
  );
}

export function editHrefFor(doc: BillingDocument, canEdit: boolean) {
  if (!canEdit) return null;
  return canEditDocument(doc) ? `${DOC_TYPE_BASE[doc.docType]}/${doc.id}/edit` : null;
}

/** A document opened over the list, ready to send or print. */
export function DocumentPreviewDialog({
  id,
  open,
  onOpenChange,
  canEdit,
}: {
  id: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canEdit: boolean;
}) {
  const { data: doc, isLoading, error } = useBillingDocument(open && id ? id : undefined);
  const [chosen, setCopies] = useState<CopyKind[] | null>(null);
  const copies = chosen ?? defaultCopies(doc?.docType ?? "invoice");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] w-full flex-col gap-3 sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{doc ? `${DOC_TYPE_LABEL[doc.docType]} preview · ${doc.status === "draft" ? "Draft" : doc.number}` : "Preview"}</DialogTitle>
          <DialogDescription>{doc?.customer.name ?? ""}</DialogDescription>
        </DialogHeader>
        {isLoading || !doc ? (
          <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
            {error ? (
              <span className="text-destructive">{(error as Error).message}</span>
            ) : (
              <>
                <LoadingSpinner size="sm" /> Loading…
              </>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              {printsCopies(doc) ? (
                <div className="flex flex-wrap items-center gap-3">
                  <CopyChooser copies={copies} onChange={setCopies} docType={doc.docType} />
                  {doc.docType === "invoice" && doc.status === "active" && canEdit && (
                    <Button variant="outline" size="sm" asChild className="h-7 text-xs">
                      <Link href={`/billing/delivery-challans/new?invoice=${doc.id}`}>
                        <Truck className="mr-1.5 h-3.5 w-3.5" /> Delivery challan
                      </Link>
                    </Button>
                  )}
                </div>
              ) : (
                <span />
              )}
              <ShareButtons doc={doc} copies={copies} editHref={editHrefFor(doc, canEdit)} />
            </div>
            <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-muted/50 p-3">
              <PrintableDocument
                doc={doc}
                copy={printsCopies(doc) ? copies[0] : undefined}
              />
            </div>
            <PrintPortal doc={doc} copies={copies} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
