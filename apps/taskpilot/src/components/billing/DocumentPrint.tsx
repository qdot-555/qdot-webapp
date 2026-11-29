"use client";

import { createPortal } from "react-dom";
import { formatCurrency } from "@/lib/format-currency";
import { isForeignCurrency } from "@/lib/billing/currencies";
import { DOC_TYPE_LABEL, documentFileName, type BillingDocument } from "@/lib/billing/types";
import { PrintSheets, type CopyKind } from "./PrintableDocument";

/**
 * The copies that print: a direct child of <body>, so no scrolling app shell
 * around it can clip the printout to one page.
 */
export function PrintPortal({ doc, copies }: { doc: BillingDocument; copies: CopyKind[] }) {
  return createPortal(<PrintSheets doc={doc} copies={copies} />, document.body);
}

/** Print, with the page title set so a PDF printer suggests the document number. */
export function printAs(number: string) {
  const previous = document.title;
  document.title = documentFileName(number);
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
    `${label} ${doc.number} from ${doc.seller.name} for ${formatCurrency(doc.total, doc.currency)}.`,
  ];
  if (doc.docType === "invoice" && Number(balance) > 0) {
    lines.push(`Amount due: ${formatCurrency(balance, doc.currency)}.`);
    if (!isForeignCurrency(doc.currency) && doc.seller.bank?.upiId) {
      lines.push(`Pay by UPI to ${doc.seller.bank.upiId}.`);
    }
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
    `Please find ${label.toLowerCase()} ${doc.number} dated ${doc.issueDate} for ${formatCurrency(doc.total, doc.currency)}.`,
    doc.docType === "invoice" && Number(balance) > 0 ? `Amount due: ${formatCurrency(balance, doc.currency)}.` : "",
    "",
    "Regards,",
    doc.seller.name,
  ]
    .filter((l, i, all) => l !== "" || all[i - 1] !== "")
    .join("\n");
  return `mailto:${doc.customer.email ?? ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
