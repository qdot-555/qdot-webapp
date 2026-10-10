import { QRCodeSVG } from "qrcode.react";
import { formatDecimal } from "@/lib/format-currency";
import { amountInWords, computeLine, formatPaise, toPaise } from "@/lib/billing/calc";
import { gstStateLabel } from "@/lib/billing/gst-states";
import { balanceDue, paymentModeLabel, type BillingDocument } from "@/lib/billing/types";
import { formatDate } from "./format";

/** Which copy a printed invoice is, as GST rules ask it to say. */
export const COPY_LABELS = {
  original: "ORIGINAL FOR RECIPIENT",
  transport: "DUPLICATE FOR TRANSPORTER",
  supplier: "TRIPLICATE FOR SUPPLIER",
} as const;

export type CopyKind = keyof typeof COPY_LABELS;

/**
 * A UPI link any payments app can scan, for the balance still due. Each value
 * is percent-encoded: URLSearchParams writes spaces as "+", which some UPI
 * apps show as a literal plus in the payee name.
 */
export function upiLink(upiId: string, payee: string, amount: string, note: string) {
  const params: [string, string][] = [
    ["pa", upiId],
    ["pn", payee],
    ["cu", "INR"],
    ["tn", note],
  ];
  if (Number(amount) > 0) params.push(["am", Number(amount).toFixed(2)]);
  return `upi://pay?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
}

/**
 * The part of the extra discount a line took, before tax: its taxable value
 * without the discount, less what was saved. Zero on documents from before the
 * discount came off before tax.
 */
function extraShare(line: BillingDocument["lines"][number], interstate: boolean) {
  return Math.max(0, toPaise(computeLine(line, interstate).taxableValue) - toPaise(line.taxableValue));
}

/**
 * The document as it prints: an A4 sheet in the usual Indian tax-invoice
 * layout. Rendered in light colours regardless of theme, since that is what
 * paper and PDFs are.
 */
export function PrintableDocument({ doc, copy }: { doc: BillingDocument; copy?: CopyKind }) {
  const seller = doc.seller;
  const buyer = doc.customer;
  const isInvoice = doc.docType === "invoice";
  const title = isInvoice ? (seller.gstin ? "TAX INVOICE" : "INVOICE") : "QUOTATION";
  const bank = seller.bank;
  const interstate = doc.isInterstate;
  const isDraftDoc = doc.status === "draft";
  const due = balanceDue(doc);
  const totalQty = doc.lines.reduce((acc, l) => acc + Number(l.quantity), 0);
  const upi =
    isInvoice && bank?.upiId && doc.status === "active" && Number(due) > 0
      ? upiLink(bank.upiId, seller.name || "Payee", due, doc.number)
      : null;

  // HSN-wise tax summary, which GST rules expect on the invoice.
  const byRate = new Map<string, { taxable: number; cgst: number; sgst: number; igst: number }>();
  for (const l of doc.lines) {
    const key = `${l.hsn ?? "—"}|${l.taxRate}`;
    const row = byRate.get(key) ?? { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    row.taxable += Number(l.taxableValue);
    row.cgst += Number(l.cgst);
    row.sgst += Number(l.sgst);
    row.igst += Number(l.igst);
    byRate.set(key, row);
  }
  const charges = doc.charges ?? [];
  for (const c of charges) {
    const key = `Charges|${Number(c.taxRate)}`;
    const row = byRate.get(key) ?? { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    // After its share of the extra discount; older documents have only the amount.
    row.taxable += Number(c.taxableValue ?? c.amount);
    row.cgst += Number(c.cgst);
    row.sgst += Number(c.sgst);
    row.igst += Number(c.igst);
    byRate.set(key, row);
  }
  const t = doc.transport;
  const hasTransport = !!t && Object.values(t).some(Boolean);

  return (
    <div
      className="billing-sheet mx-auto w-full max-w-[210mm] rounded-xl border bg-white p-8 text-[12px] leading-snug text-neutral-900 shadow-sm"
    >
      <div className="flex items-start justify-between gap-6 border-b border-neutral-300 pb-4">
        <div className="flex gap-3">
          {seller.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={seller.logoUrl} alt="" className="h-14 w-14 object-contain" />
          )}
          <div>
            <div className="text-lg font-bold">{seller.name || "Your company"}</div>
            {seller.address && <div className="whitespace-pre-line text-neutral-600">{seller.address}</div>}
            <div className="text-neutral-600">
              {[seller.phone, seller.email].filter(Boolean).join(" · ")}
            </div>
            {seller.gstin && <div className="font-medium">GSTIN: {seller.gstin}</div>}
            {seller.pan && <div className="text-neutral-600">PAN: {seller.pan}</div>}
          </div>
        </div>
        <div className="text-right">
          <div className="text-base font-bold tracking-wide text-neutral-700">{title}</div>
          {/* A draft is not a tax invoice yet, so it is no one's copy. */}
          {copy && isInvoice && !isDraftDoc && (
            <div className="text-[10px] font-semibold tracking-wider text-neutral-500">{COPY_LABELS[copy]}</div>
          )}
          <div className="mt-1 text-sm font-semibold">{isDraftDoc ? "Draft — not yet numbered" : doc.number}</div>
          {doc.status === "cancelled" && (
            <div className="mt-1 font-bold uppercase text-red-600">Cancelled</div>
          )}
          {isDraftDoc && <div className="mt-1 font-bold uppercase text-amber-600">Draft</div>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-6 border-b border-neutral-300 py-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Bill to</div>
          <div className="mt-1 font-semibold">{buyer.name}</div>
          {buyer.contactName && <div>{buyer.contactName}</div>}
          {buyer.address && <div className="whitespace-pre-line text-neutral-600">{buyer.address}</div>}
          <div className="text-neutral-600">{[buyer.phone, buyer.email].filter(Boolean).join(" · ")}</div>
          {buyer.gstin && <div className="font-medium">GSTIN: {buyer.gstin}</div>}
        </div>
        <div className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-0.5">
          <span className="text-neutral-500">{isInvoice ? "Invoice date" : "Quotation date"}</span>
          <span className="text-right">{formatDate(doc.issueDate)}</span>
          {doc.dueDate && (
            <>
              <span className="text-neutral-500">{isInvoice ? "Due date" : "Valid till"}</span>
              <span className="text-right">{formatDate(doc.dueDate)}</span>
            </>
          )}
          {doc.placeOfSupply && (
            <>
              <span className="text-neutral-500">Place of supply</span>
              <span className="text-right">{gstStateLabel(doc.placeOfSupply)}</span>
            </>
          )}
          {doc.reference && (
            <>
              <span className="text-neutral-500">Reference</span>
              <span className="text-right">{doc.reference}</span>
            </>
          )}
          {hasTransport && t?.ewayBillNumber && (
            <>
              <span className="text-neutral-500">E-way bill</span>
              <span className="text-right">
                {t.ewayBillNumber}
                {t.ewayBillDate ? ` · ${formatDate(t.ewayBillDate)}` : ""}
              </span>
            </>
          )}
          {hasTransport && t?.vehicleNumber && (
            <>
              <span className="text-neutral-500">Vehicle no.</span>
              <span className="text-right">{t.vehicleNumber}</span>
            </>
          )}
          {hasTransport && (t?.transporterName || t?.transporterId) && (
            <>
              <span className="text-neutral-500">Transporter</span>
              <span className="text-right">
                {[t?.transporterName, t?.transporterId].filter(Boolean).join(" · ")}
              </span>
            </>
          )}
          {hasTransport && t?.distanceKm && (
            <>
              <span className="text-neutral-500">Distance</span>
              <span className="text-right">{t.distanceKm} km</span>
            </>
          )}
        </div>
      </div>

      <table className="mt-4 w-full border-collapse">
        <thead>
          <tr className="border-y border-neutral-300 bg-neutral-100 text-left text-[10px] uppercase tracking-wider text-neutral-600">
            <th className="px-2 py-1.5">#</th>
            <th className="px-2 py-1.5">Item</th>
            <th className="px-2 py-1.5">HSN/SAC</th>
            <th className="px-2 py-1.5 text-right">Qty</th>
            <th className="px-2 py-1.5 text-right">Rate</th>
            <th className="px-2 py-1.5 text-right">Disc</th>
            <th className="px-2 py-1.5 text-right">Taxable</th>
            <th className="px-2 py-1.5 text-right">GST</th>
            <th className="px-2 py-1.5 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {doc.lines.map((l, i) => (
            <tr key={l.id} className="border-b border-neutral-200 align-top">
              <td className="px-2 py-1.5">{i + 1}</td>
              <td className="px-2 py-1.5">
                <div className="font-medium">{l.name}</div>
                {l.description && <div className="text-neutral-500">{l.description}</div>}
              </td>
              <td className="px-2 py-1.5">{l.hsn ?? ""}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {Number(l.quantity).toString()} {l.unit ?? ""}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {formatDecimal(l.unitPrice)}
                {l.priceIncludesTax && <div className="text-[10px] text-neutral-500">incl. tax</div>}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {Number(l.discountAmount) > 0 ? formatDecimal(l.discountAmount) : "—"}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {formatDecimal(l.taxableValue)}
                {extraShare(l, interstate) > 0 && (
                  <div className="text-[10px] text-neutral-500">
                    after −{formatDecimal(formatPaise(extraShare(l, interstate)))} extra disc.
                  </div>
                )}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {formatDecimal(Number(l.cgst) + Number(l.sgst) + Number(l.igst))}
                <div className="text-[10px] text-neutral-500">{l.taxRate}%</div>
              </td>
              <td className="px-2 py-1.5 text-right font-medium tabular-nums">{formatDecimal(l.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-2 text-right text-[11px] text-neutral-600">
        Total items / qty: {doc.lines.length} / {Number(totalQty.toFixed(3)).toString()}
      </div>

      <div className="mt-4 grid grid-cols-[1fr_16rem] gap-6">
        <div className="space-y-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Amount in words</div>
            <div className="font-medium">{amountInWords(doc.total)}</div>
          </div>

          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-y border-neutral-300 text-left text-neutral-500">
                <th className="py-1 pr-2">HSN/SAC</th>
                <th className="py-1 pr-2 text-right">Taxable</th>
                {interstate ? (
                  <th className="py-1 pr-2 text-right">IGST</th>
                ) : (
                  <>
                    <th className="py-1 pr-2 text-right">CGST</th>
                    <th className="py-1 pr-2 text-right">SGST</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {[...byRate.entries()].map(([key, r]) => {
                const [hsn, rate] = key.split("|");
                return (
                  <tr key={key} className="border-b border-neutral-200">
                    <td className="py-1 pr-2">
                      {hsn} <span className="text-neutral-500">@ {rate}%</span>
                    </td>
                    <td className="py-1 pr-2 text-right tabular-nums">{formatDecimal(r.taxable)}</td>
                    {interstate ? (
                      <td className="py-1 pr-2 text-right tabular-nums">{formatDecimal(r.igst)}</td>
                    ) : (
                      <>
                        <td className="py-1 pr-2 text-right tabular-nums">{formatDecimal(r.cgst)}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{formatDecimal(r.sgst)}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>

          {isInvoice && bank && (bank.accountNumber || bank.upiId) && (
            <div className="flex items-start gap-5">
              {upi && (
                <div className="text-center">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Pay using UPI</div>
                  <QRCodeSVG value={upi} size={84} className="mt-1" />
                </div>
              )}
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Bank details</div>
                {bank.bankName && <div>Bank: {bank.bankName}</div>}
                {bank.accountName && <div>Account name: {bank.accountName}</div>}
                {bank.accountNumber && <div>Account #: {bank.accountNumber}</div>}
                {bank.ifsc && <div>IFSC: {bank.ifsc}</div>}
                {bank.branch && <div>Branch: {bank.branch}</div>}
                {bank.upiId && <div>UPI: {bank.upiId}</div>}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-1">
          <SumRow label="Subtotal" value={doc.subtotal} />
          {Number(doc.discountTotal) > 0 && <SumRow label="Discount" value={`-${doc.discountTotal}`} />}
          {charges.map((c, i) => (
            <SumRow key={`${c.name}-${i}`} label={`${c.name} (${Number(c.taxRate)}% GST)`} value={c.amount} />
          ))}
          {/* The extra discount comes off before tax, so it sits above the taxable amount. */}
          {Number(doc.extraDiscount) > 0 && <SumRow label="Extra discount" value={`-${doc.extraDiscount}`} />}
          <SumRow label="Taxable amount" value={doc.taxableTotal} />
          {interstate ? (
            <SumRow label="IGST" value={doc.igstTotal} />
          ) : (
            <>
              <SumRow label="CGST" value={doc.cgstTotal} />
              <SumRow label="SGST" value={doc.sgstTotal} />
            </>
          )}
          {Number(doc.roundOff) !== 0 && <SumRow label="Round off" value={doc.roundOff} />}
          <div className="flex justify-between border-y border-neutral-400 py-1.5 text-sm font-bold">
            <span>Total</span>
            <span className="tabular-nums">₹{formatDecimal(doc.total)}</span>
          </div>
          {isInvoice && Number(doc.amountPaid) > 0 && (
            <>
              <SumRow label="Amount paid" value={doc.amountPaid} />
              {doc.payments.map((p) => (
                <div key={p.id} className="text-right text-[10px] text-neutral-500">
                  ₹{formatDecimal(p.amount)} paid via {paymentModeLabel(p.mode)} on {formatDate(p.paidOn)}
                </div>
              ))}
              <SumRow label="Total amount due" value={due} bold />
            </>
          )}
        </div>
      </div>

      {(doc.notes || doc.terms) && (
        <div className="mt-6 grid grid-cols-2 gap-6 border-t border-neutral-300 pt-3">
          {doc.notes && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Notes</div>
              <div className="whitespace-pre-line">{doc.notes}</div>
            </div>
          )}
          {doc.terms && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">Terms & conditions</div>
              <div className="whitespace-pre-line">{doc.terms}</div>
            </div>
          )}
        </div>
      )}

      <div className="mt-8 flex justify-end">
        <div className="text-center">
          <div className="font-medium">For {seller.name || "the company"}</div>
          {doc.signatureUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={doc.signatureUrl} alt="Signature" className="mx-auto my-1 h-12 max-w-48 object-contain" />
          ) : (
            <div className="h-12" />
          )}
          <div className="border-t border-neutral-400 px-6 pt-1 text-neutral-600">Authorised signatory</div>
        </div>
      </div>
    </div>
  );
}

function SumRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "font-semibold" : "text-neutral-600"}`}>
      <span>{label}</span>
      <span className="tabular-nums text-neutral-900">{formatDecimal(value)}</span>
    </div>
  );
}
