"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Mail, MessageCircle, Pencil, Printer } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DOC_TYPE_BASE, DOC_TYPE_LABEL, balanceDue, canEditDocument, type BillingDocument } from "@/lib/billing/types";
import { COPY_LABELS, PrintableDocument, type CopyKind } from "./PrintableDocument";
import { PrintPortal, emailLink, printAs, whatsappLink } from "./DocumentPrint";
import { useBillingDocument, useDownloadPdf } from "./hooks";

const COPY_CHOICES: { kind: CopyKind; label: string }[] = [
  { kind: "original", label: "Customer" },
  { kind: "transport", label: "Transport" },
  { kind: "supplier", label: "Supplier" },
];

/** Which copies to print, as checkboxes. At least one stays ticked. */
export function CopyChooser({
  copies,
  onChange,
}: {
  copies: CopyKind[];
  onChange: (copies: CopyKind[]) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {COPY_CHOICES.map((c) => (
        <label key={c.kind} className="flex items-center gap-1.5" title={COPY_LABELS[c.kind]}>
          <Checkbox
            checked={copies.includes(c.kind)}
            onCheckedChange={(v) => {
              const next = v === true ? [...copies, c.kind] : copies.filter((k) => k !== c.kind);
              // In the order they print, not the order they were ticked.
              if (next.length > 0) onChange(COPY_CHOICES.map((x) => x.kind).filter((k) => next.includes(k)));
            }}
          />
          {c.label}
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
      <Button
        variant="outline"
        size={size}
        onClick={() => download.mutate({ doc, copies })}
        disabled={download.isPending}
        aria-busy={download.isPending}
      >
        {download.isPending ? (
          <LoadingSpinner size="sm" className="mr-1.5" />
        ) : (
          <Download className="mr-1.5 h-4 w-4" />
        )}
        {download.isPending ? "Preparing PDF…" : "Download"}
      </Button>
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
  const [copies, setCopies] = useState<CopyKind[]>(["original"]);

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
              {doc.docType === "invoice" && doc.status !== "draft" ? (
                <CopyChooser copies={copies} onChange={setCopies} />
              ) : (
                <span />
              )}
              <ShareButtons doc={doc} copies={copies} editHref={editHrefFor(doc, canEdit)} />
            </div>
            <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-muted/50 p-3">
              <PrintableDocument
                doc={doc}
                copy={doc.docType === "invoice" && doc.status !== "draft" ? copies[0] : undefined}
              />
            </div>
            <PrintPortal doc={doc} copies={copies} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
