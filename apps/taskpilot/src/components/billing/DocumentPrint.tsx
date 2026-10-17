"use client";

import { createPortal } from "react-dom";
import { DOC_TYPE_LABEL, type BillingDocument } from "@/lib/billing/types";
import { PrintableDocument, type CopyKind } from "./PrintableDocument";
import { pageCss } from "./templates/InvoiceSheet";

/**
 * The copies that print: a direct child of <body>, so no scrolling app shell
 * around it can clip the printout to one page. Each copy starts a new page.
 */
export function PrintPortal({ doc, copies }: { doc: BillingDocument; copies: CopyKind[] }) {
  // A draft prints once, unlabelled: the copies are for an issued invoice.
  const list = doc.docType === "invoice" && doc.status !== "draft" && copies.length > 0 ? copies : [undefined];
  return createPortal(
    <div id="billing-print-root">
      <style>{pageCss(doc.template.options.layout)}</style>
      {list.map((copy, i) => (
        <PrintableDocument key={copy ?? i} doc={doc} copy={copy} />
      ))}
    </div>,
    document.body
  );
}

/** Print, with the page title set so "Save as PDF" suggests the document number. */
export function printAs(number: string) {
  const previous = document.title;
  document.title = number.replace(/[\/:*?"<>|]/g, "-");
  window.print();
  document.title = previous;
}

/** A WhatsApp chat to the customer with the invoice summary filled in. */
export function whatsappLink(doc: BillingDocument, balance: string) {
  const digits = (doc.customer.phone ?? "").replace(/\D/g, "");
  // Ten digits is an Indian mobile without the country code.
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const label = DOC_TYPE_LABEL[doc.docType];
  const lines = [
    `Hi ${doc.customer.contactName || doc.customer.name},`,
    `${label} ${doc.number} from ${doc.seller.name} for ₹${Number(doc.total).toFixed(2)}.`,
  ];
  if (doc.docType === "invoice" && Number(balance) > 0) {
    lines.push(`Amount due: ₹${Number(balance).toFixed(2)}.`);
    if (doc.seller.bank?.upiId) lines.push(`Pay by UPI to ${doc.seller.bank.upiId}.`);
  }
  lines.push("Thank you!");
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`;
}

export function emailLink(doc: BillingDocument, balance: string) {
  const label = DOC_TYPE_LABEL[doc.docType];
  const subject = `${label} ${doc.number} from ${doc.seller.name}`;
  const body = [
    `Dear ${doc.customer.contactName || doc.customer.name},`,
    "",
    `Please find ${label.toLowerCase()} ${doc.number} dated ${doc.issueDate} for ₹${Number(doc.total).toFixed(2)}.`,
    doc.docType === "invoice" && Number(balance) > 0 ? `Amount due: ₹${Number(balance).toFixed(2)}.` : "",
    "",
    "Regards,",
    doc.seller.name,
  ]
    .filter((l, i, all) => l !== "" || all[i - 1] !== "")
    .join("\n");
  return `mailto:${doc.customer.email ?? ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
