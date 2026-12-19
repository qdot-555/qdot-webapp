/**
 * Billing questions the way people really type them, and where each one should
 * land in the assistant: the workspace's own figures, a create-invoice request,
 * or the help topic that answers it.
 *
 * The route mirrors the assistant's own order (see `use-help-assistant.ts` and
 * `HomeAssistant.tsx`): invoice request, then billing figures, then shop orders,
 * then other actions, then the help index. Gemini answers from the same topics,
 * so a question that reaches the right topic here has the facts it needs there.
 */

import { describe, expect, it } from "vitest";
import { parseAction } from "@/lib/help/actions";
import { billingQuestion } from "@/lib/help/billing-answer";
import { parseInvoiceRequest } from "@/lib/help/invoice-parse";
import { isOrderQuestion } from "@/lib/help/order-answer";
import { searchHelp } from "@/lib/help/search";

function route(question: string): string {
  if (parseInvoiceRequest(question)) return "invoice";
  const billing = billingQuestion(question);
  if (billing) return billing.kind === "summary" ? `fig:${billing.focus}` : `fig:${billing.kind}`;
  if (isOrderQuestion(question)) return "order";
  const action = parseAction(question);
  if (action) return `action:${action.kind}`;
  return `topic:${searchHelp(question, 1)[0]?.id ?? "none"}`;
}

const BANK: Array<[string, string]> = [
  // Getting started
  ["what can i do in billing", "topic:billing-overview"],
  ["how to start billing", "topic:billing-setup"],
  ["what should i setup before making first invoice", "topic:billing-setup"],
  ["billing says need organization workspace", "topic:billing-org-needed"],
  ["who can create invoices", "topic:billing-roles"],
  ["why i cant edit invoice as viewer", "topic:billing-roles"],

  // GST basics
  ["where do i add my gstin", "topic:billing-gst-question"],
  ["my business is not registered in gst can i still bill", "topic:billing-gst-question"],
  ["what is bill of supply", "topic:billing-gst-question"],
  ["gst state not set error", "topic:billing-gst-state"],
  ["why igst is coming instead of cgst sgst", "topic:billing-gst-split"],
  ["cgst sgst not showing", "topic:billing-gst-split"],
  ["how is gst calculated", "topic:billing-gst-split"],
  ["what is place of supply", "topic:billing-place-of-supply"],
  ["change place of supply", "topic:billing-place-of-supply"],
  ["why no gst on my invoice", "topic:billing-no-tax"],
  ["reverse charge invoice", "topic:billing-supply-types"],
  ["how to make export invoice", "topic:billing-supply-types"],
  ["export under lut", "topic:billing-supply-types"],
  ["we have two gst numbers in different states", "topic:billing-multi-gstin"],
  ["bill from another gstin", "topic:billing-multi-gstin"],
  ["e invoice irn generate", "topic:billing-einvoice"],
  ["e-invoicing is turned on cannot issue", "topic:billing-einvoice"],
  ["where to put hsn code", "topic:billing-hsn"],
  ["hsn summary on invoice", "topic:billing-hsn"],

  // Making an invoice
  ["how to make invoice", "topic:billing-create-invoice"],
  ["how do i create a bill", "topic:billing-create-invoice"],
  ["new invoice", "topic:billing-create-invoice"],
  ["how to add new customer", "topic:billing-customer"],
  ["how to add product in invoice", "topic:billing-products"],
  ["price includes gst", "topic:billing-products"],
  ["how to give discount", "topic:billing-discounts"],
  ["discount on full bill", "topic:billing-discounts"],
  ["add freight charges", "topic:billing-charges"],
  ["packing and transport charges on invoice", "topic:billing-charges"],
  ["round off total", "topic:billing-round-off"],
  ["how to change due date", "topic:billing-due-date"],
  ["payment terms 30 days", "topic:billing-due-date"],
  ["quotation validity days", "topic:billing-due-date"],
  ["add terms and conditions", "topic:billing-notes-terms"],
  ["default notes on every invoice", "topic:billing-notes-terms"],
  ["ship to different address", "topic:billing-ship-to"],
  ["delivery address different from billing address", "topic:billing-ship-to"],
  ["what is draft", "topic:billing-drafts"],
  ["how to issue a draft invoice", "topic:billing-drafts"],
  ["how do i make a delivery challan", "topic:billing-delivery-challan"],
  ["create challan for job work", "topic:billing-delivery-challan"],
  ["how to convert challan to invoice", "topic:billing-challan-status"],
  ["print triplicate for consigner", "topic:billing-challan-copies"],
  ["e way bill", "topic:billing-ewaybill"],
  ["where to enter vehicle number", "topic:billing-ewaybill"],
  ["invoice from shop order", "topic:billing-shop-orders"],

  // After issuing
  ["what does partially paid mean", "topic:billing-statuses"],
  ["invoice status meaning", "topic:billing-statuses"],
  ["i made mistake in invoice how to correct", "topic:billing-edit"],
  ["edit issued invoice", "topic:billing-edit"],
  ["how to delete invoice", "topic:billing-cancel"],
  ["cancel invoice", "topic:billing-cancel"],
  ["how to record payment", "topic:billing-payments"],
  ["customer paid half amount", "topic:billing-payments"],
  ["mark invoice as paid", "topic:billing-payments"],
  ["customer deducted tds", "topic:billing-tds"],
  ["where can i see all payments", "topic:billing-payments-tab"],
  ["delete wrong payment", "topic:billing-payments-tab"],
  ["customer returned goods", "topic:billing-notes"],
  ["what is credit note", "topic:billing-notes"],
  ["how to make debit note", "topic:billing-notes"],
  ["how to make quotation", "topic:billing-quotations"],
  ["convert quotation to invoice", "topic:billing-quotations"],
  ["estimate", "topic:billing-quotations"],
  ["download invoice pdf", "topic:billing-print"],
  ["send invoice on whatsapp", "topic:billing-print"],
  ["email invoice to customer", "topic:billing-print"],
  ["print duplicate copy", "topic:billing-print"],
  ["search old invoice", "topic:billing-lists"],

  // Settings
  ["change invoice number", "topic:billing-numbering"],
  ["start invoice number from 101", "topic:billing-numbering"],
  ["change invoice prefix", "topic:billing-numbering"],
  ["change invoice template", "topic:billing-templates"],
  ["change invoice colour", "topic:billing-templates"],
  ["add logo on invoice", "topic:billing-logo"],
  ["add bank details on invoice", "topic:billing-bank"],
  ["upi id on invoice", "topic:billing-bank"],
  ["add signature", "topic:billing-bank"],
  ["ifsc", "topic:billing-bank"],
  ["add vehicle number field", "topic:billing-custom-fields"],
  ["add po number on invoice", "topic:billing-custom-fields"],

  // GST returns for a period
  ["how to file gstr 1", "topic:billing-gst-returns"],
  ["download gstr1 json for october", "topic:billing-gst-returns"],
  ["gst return for the quarter", "topic:billing-gst-returns"],

  // Expenses kept outside the invoice
  ["where do i add cab fare", "topic:billing-expenses"],

  // Not built: say so, do not invent
  ["file gstr 3b", "topic:billing-gst-returns"],
  ["recurring invoice", "topic:billing-not-built"],
  ["send payment reminder", "topic:billing-not-built"],
  ["purchase bill entry", "topic:billing-purchases"],
  ["export to tally", "topic:billing-not-built"],
  ["export invoices to excel", "topic:billing-list-downloads"],
  ["download sales report for last month", "topic:billing-list-downloads"],
  ["bulk download invoices", "topic:billing-list-downloads"],

  // Figures from the workspace
  ["how much money is pending", "fig:collect"],
  ["outstanding amount", "fig:collect"],
  ["total outstanding", "fig:collect"],
  ["total sales this month", "fig:month"],
  ["this month sales", "fig:month"],
  ["sales this year", "fig:sales"],
  ["what is my turnover", "fig:sales"],
  ["how much gst did i collect", "fig:tax"],
  ["how much payment received", "fig:received"],
  ["overdue amount", "fig:overdue"],
  ["billing summary", "fig:all"],
  ["who has not paid", "fig:unpaid"],
  ["show unpaid invoices", "fig:unpaid"],
  ["list overdue invoices", "fig:unpaid"],
  ["how much does Ravi Traders owe", "fig:customer"],
  ["show INV/26-27/0004", "fig:document"],

  // Doing it for them
  ["create invoice for Ravi Traders, 10 Cement bag at 450, 18% GST", "invoice"],
];

describe("billing questions reach the right answer", () => {
  it("routes every question in the bank", () => {
    const wrong = BANK.map(([q, want]) => ({ q, want, got: route(q) })).filter((r) => r.got !== r.want);
    if (wrong.length) console.log(wrong.map((r) => `${r.q}  →  ${r.got}  (want ${r.want})`).join("\n"));
    expect(wrong).toEqual([]);
  });
});
