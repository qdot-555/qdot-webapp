import { formatPaise } from "@/lib/billing/calc";
import { gstStateLabel } from "@/lib/billing/gst-states";
import {
  REGISTER_TITLE,
  balance,
  counts,
  dmy,
  periodText,
  registerTotals,
  statusWord,
  type RegisterMeta,
  type RegisterRow,
} from "@/lib/billing/report/register-model";
import { paymentModeLabel } from "@/lib/billing/types";

/** Landscape A4, small type: a register is wide. */
export const REGISTER_PRINT_CSS = `
@page { size: A4 landscape; margin: 10mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 9px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #111; background: #fff; }
h1 { font-size: 15px; margin: 0; }
.meta { color: #555; margin: 2px 0 8px; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; }
th, td { border-bottom: 1px solid #ddd; padding: 3px 4px; text-align: left; vertical-align: top; }
th { background: #f3f4f6; font-weight: 600; white-space: nowrap; }
.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.muted { color: #888; }
.void td { color: #999; text-decoration: line-through; }
.void td.keep { text-decoration: none; }
tfoot td { font-weight: 700; border-top: 2px solid #111; border-bottom: none; }
`;

const money = (paise: number) => Number(formatPaise(paise)).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The bill-wise register, for the PDF download. */
export function RegisterPrint({ rows, meta, today }: { rows: RegisterRow[]; meta: RegisterMeta; today: string }) {
  const isInvoice = meta.type === "invoice";
  const isNote = meta.type === "credit_note" || meta.type === "debit_note";
  const t = registerTotals(rows);
  return (
    <main>
      <h1>{REGISTER_TITLE[meta.type]}</h1>
      <p className="meta">
        {meta.company}
        {meta.gstin ? ` · GSTIN ${meta.gstin}` : ""} · {periodText(meta)}
        {meta.filters.length ? ` · ${meta.filters.join(" · ")}` : ""} · Made on {meta.generatedAt}
      </p>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Number</th>
            <th>Customer</th>
            <th>GSTIN</th>
            <th>Place of supply</th>
            {isNote && <th>Against</th>}
            <th>Status</th>
            <th className="n">Taxable</th>
            <th className="n">CGST</th>
            <th className="n">SGST</th>
            <th className="n">IGST</th>
            <th className="n">Cess</th>
            <th className="n">Total</th>
            {isInvoice && <th className="n">Paid</th>}
            {isInvoice && <th className="n">Balance</th>}
            {isInvoice && <th>Mode</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={counts(r) ? undefined : "void"}>
              <td>{dmy(r.issueDate)}</td>
              <td>{r.number}</td>
              <td>{r.customer.name}</td>
              <td>{r.customer.gstin ?? <span className="muted">—</span>}</td>
              <td>{r.placeOfSupply ? gstStateLabel(r.placeOfSupply) : "—"}</td>
              {isNote && <td>{r.against ?? "—"}</td>}
              <td className="keep">{statusWord(r, today)}</td>
              <td className="n">{money(r.taxable)}</td>
              <td className="n">{money(r.cgst)}</td>
              <td className="n">{money(r.sgst)}</td>
              <td className="n">{money(r.igst)}</td>
              <td className="n">{money(r.cess)}</td>
              <td className="n">{money(r.total)}</td>
              {isInvoice && <td className="n">{money(Math.min(r.paid, r.payable))}</td>}
              {isInvoice && <td className="n">{money(balance(r))}</td>}
              {isInvoice && <td>{r.modes.map(paymentModeLabel).join(", ")}</td>}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={isNote ? 7 : 6}>
              Total · {t.bills} bill{t.bills === 1 ? "" : "s"}
              {rows.length > t.bills ? ` (${rows.length - t.bills} cancelled or draft not counted)` : ""}
            </td>
            <td className="n">{money(t.taxable)}</td>
            <td className="n">{money(t.cgst)}</td>
            <td className="n">{money(t.sgst)}</td>
            <td className="n">{money(t.igst)}</td>
            <td className="n">{money(t.cess)}</td>
            <td className="n">{money(t.total)}</td>
            {isInvoice && <td className="n">{money(t.paid)}</td>}
            {isInvoice && <td className="n">{money(t.balance)}</td>}
            {isInvoice && <td />}
          </tr>
        </tfoot>
      </table>
      {rows.length === 0 && <p className="meta">Nothing in this list for the period.</p>}
    </main>
  );
}
