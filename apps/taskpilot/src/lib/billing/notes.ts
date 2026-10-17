/**
 * Credit and debit notes against an invoice: how much is left to credit.
 * Client-safe, so the editor shows the same limit the server enforces.
 */

import { toPaise } from "./calc";

/**
 * The value an invoice still has for a credit note to take off: what it was
 * payable for, plus debit notes, less credit notes already issued. GST
 * Section 34 lets a credit note reduce a supply, never past nothing.
 */
export function creditRoom(invoiceTotal: string, notes: Array<{ docType: string; total: string }>): number {
  return notes.reduce(
    (room, n) =>
      n.docType === "debit_note" ? room + toPaise(n.total) : n.docType === "credit_note" ? room - toPaise(n.total) : room,
    toPaise(invoiceTotal)
  );
}

/** The issued notes on an invoice other than one being edited, as `creditRoom` counts them. */
export function issuedNotesExcept<T extends { id: string; status: string }>(notes: T[], exceptId?: string | null): T[] {
  return notes.filter((n) => n.status === "active" && n.id !== exceptId);
}
