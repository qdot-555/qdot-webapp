/**
 * The blocks every layout is built from. Each reads the sheet model, so an
 * option that hides a block hides it on every layout. Sizes are in `em` so the
 * template's font size scales the whole sheet.
 */

import { QRCodeSVG } from "qrcode.react";
import { cn } from "@/lib/utils";
import type { ColumnModel, LineRowModel, MetaRow, PartyModel, SheetModel, SumRowModel } from "./model";

export function Label({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("text-[0.83em] font-semibold uppercase tracking-wider text-neutral-500", className)}>
      {children}
    </div>
  );
}

export function SellerBlock({
  m,
  align = "left",
  nameClassName,
  inverted,
}: {
  m: SheetModel;
  align?: "left" | "center";
  nameClassName?: string;
  inverted?: boolean;
}) {
  const s = m.seller;
  const muted = inverted ? "text-white/80" : "text-neutral-600";
  return (
    <div className={cn("flex gap-3", align === "center" && "flex-col items-center text-center")}>
      {s.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={s.logoUrl} alt="" className="h-[4.7em] w-[4.7em] object-contain" />
      )}
      {s.show && (
        <div>
          <div className={cn("text-[1.5em] font-bold", nameClassName)}>{s.name}</div>
          {s.brand && <div className={cn("font-medium", muted)}>{s.brand}</div>}
          {s.lines.map((line, i) => (
            <div key={`${i}-${line}`} className={cn("whitespace-pre-line", muted)}>
              {line}
            </div>
          ))}
          {s.gstin && <div className="font-medium">GSTIN: {s.gstin}</div>}
          {s.pan && <div className={muted}>PAN: {s.pan}</div>}
        </div>
      )}
    </div>
  );
}

/** Title, export declaration, copy, number and status. */
export function TitleBlock({
  m,
  align = "right",
  titleClassName,
  inverted,
}: {
  m: SheetModel;
  align?: "left" | "right" | "center";
  titleClassName?: string;
  inverted?: boolean;
}) {
  return (
    <div className={cn(align === "right" && "text-right", align === "center" && "text-center")}>
      <div className={cn("text-[1.33em] font-bold tracking-wide", inverted ? "text-white" : "text-neutral-700", titleClassName)}>
        {m.title}
      </div>
      {m.declaration && (
        <div className={cn("text-[0.83em] font-medium", inverted ? "text-white/80" : "text-neutral-600")}>{m.declaration}</div>
      )}
      {m.copyLabel && (
        <div className={cn("text-[0.83em] font-semibold tracking-wider", inverted ? "text-white/70" : "text-neutral-500")}>
          {m.copyLabel}
        </div>
      )}
      <div className="mt-1 text-[1.17em] font-semibold">{m.number}</div>
      <StatusBadge m={m} />
    </div>
  );
}

export function StatusBadge({ m }: { m: SheetModel }) {
  if (m.status === "cancelled") return <div className="mt-1 font-bold uppercase text-red-600">Cancelled</div>;
  if (m.status === "draft") return <div className="mt-1 font-bold uppercase text-amber-600">Draft</div>;
  return null;
}

export function PartyBlock({ party }: { party: PartyModel }) {
  return (
    <div>
      <Label>{party.heading}</Label>
      <div className="mt-1 font-semibold">{party.name}</div>
      {party.lines.map((line, i) => (
        <div key={`${i}-${line}`} className="whitespace-pre-line text-neutral-600">
          {line}
        </div>
      ))}
      {party.gstin && <div className="font-medium">GSTIN: {party.gstin}</div>}
    </div>
  );
}

export function PartiesStack({ m, className }: { m: SheetModel; className?: string }) {
  return (
    <div className={cn("space-y-3", className)}>
      {m.parties.map((p) => (
        <PartyBlock key={p.heading} party={p} />
      ))}
    </div>
  );
}

/** The parties side by side, each in its own column. */
export function PartiesRow({ m, boxed, className }: { m: SheetModel; boxed?: boolean; className?: string }) {
  return (
    <div
      className={cn("grid gap-6", className)}
      style={{ gridTemplateColumns: `repeat(${m.parties.length}, minmax(0, 1fr))` }}
    >
      {m.parties.map((p) => (
        <div key={p.heading} className={cn(boxed && "border border-neutral-400 p-3")}>
          <PartyBlock party={p} />
        </div>
      ))}
    </div>
  );
}

export function MetaGrid({ rows, className }: { rows: MetaRow[]; className?: string }) {
  if (rows.length === 0) return null;
  return (
    <div className={cn("grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-0.5", className)}>
      {rows.map((r, i) => (
        <MetaPair key={`${i}-${r.label}`} row={r} />
      ))}
    </div>
  );
}

function MetaPair({ row }: { row: MetaRow }) {
  return (
    <>
      <span className="text-neutral-500">{row.label}</span>
      <span className="text-right">{row.value}</span>
    </>
  );
}

/** The meta rows as a horizontal strip of label-over-value cells. */
export function MetaStrip({ rows }: { rows: MetaRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="grid grid-cols-4 gap-x-4 gap-y-2 border-b border-neutral-300 py-3">
      {rows.map((r, i) => (
        <div key={`${i}-${r.label}`}>
          <Label>{r.label}</Label>
          <div className="font-medium">{r.value}</div>
        </div>
      ))}
    </div>
  );
}

export function Notice({ m }: { m: SheetModel }) {
  if (!m.notice) return null;
  return <div className="mt-2 text-[0.92em] font-medium text-neutral-700">{m.notice}</div>;
}

export type HeaderStyle = "muted" | "accent" | "plain";

function cellAlign(c: ColumnModel) {
  return c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left";
}

function LineCell({ col, line, largeImage }: { col: ColumnModel; line: LineRowModel; largeImage?: boolean }) {
  switch (col.id) {
    case "index":
      return <>{line.index}</>;
    case "image":
      return line.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={line.imageUrl}
          alt=""
          className={cn("mx-auto rounded object-cover", largeImage ? "h-[5em] w-[5em]" : "h-[3.3em] w-[3.3em]")}
        />
      ) : null;
    case "item":
      return (
        <>
          <div className="font-medium">{line.name}</div>
          {line.description && <div className="whitespace-pre-line text-neutral-500">{line.description}</div>}
          {line.fields.map((f) => (
            <div key={f.label} className="text-[0.83em] text-neutral-500">
              {f.label}: {f.value}
            </div>
          ))}
        </>
      );
    case "period":
      return <>{line.period}</>;
    case "hsn":
      return <>{line.hsn}</>;
    case "qty":
      return <>{line.qty}</>;
    case "rate":
      return (
        <>
          {line.rate}
          {line.rateNote && <div className="text-[0.83em] text-neutral-500">{line.rateNote}</div>}
        </>
      );
    case "discount":
      return <>{line.discount}</>;
    case "taxable":
      return (
        <>
          {line.taxable}
          {line.taxableNote && <div className="text-[0.83em] text-neutral-500">{line.taxableNote}</div>}
        </>
      );
    case "tax":
      return (
        <>
          {line.tax}
          <div className="text-[0.83em] text-neutral-500">{line.taxNote}</div>
        </>
      );
    case "amount":
      return <span className="font-medium">{line.total}</span>;
  }
}

export function LineTable({
  m,
  header = "muted",
  ruled,
  dense,
  largeImages,
}: {
  m: SheetModel;
  header?: HeaderStyle;
  /** Borders on every cell. */
  ruled?: boolean;
  dense?: boolean;
  largeImages?: boolean;
}) {
  const pad = dense ? "px-1.5 py-0.5" : "px-2 py-1.5";
  const striped = m.options.layout.stripedRows;
  const border = ruled ? "border border-neutral-300" : "";
  return (
    <table className={cn("w-full border-collapse", ruled && "border border-neutral-400")}>
      <thead>
        <tr
          className={cn(
            "text-[0.83em] uppercase tracking-wider",
            header === "muted" && "border-y border-neutral-300 bg-neutral-100 text-neutral-600",
            header === "accent" && "bg-[var(--accent)] text-white",
            header === "plain" && "border-b-2 border-[var(--accent)] text-neutral-700"
          )}
        >
          {m.columns.map((c) => (
            <th
              key={c.id}
              className={cn(pad, border, cellAlign(c), c.id === "item" && "w-[38%]", c.id === "image" && (largeImages ? "w-[6.5em]" : "w-[4.5em]"))}
            >
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {m.lines.map((line, i) => (
          <LineRows
            key={line.id}
            m={m}
            line={line}
            pad={pad}
            border={border}
            stripe={striped && i % 2 === 1}
            largeImages={largeImages}
          />
        ))}
      </tbody>
    </table>
  );
}

function LineRows({
  m,
  line,
  pad,
  border,
  stripe,
  largeImages,
}: {
  m: SheetModel;
  line: LineRowModel;
  pad: string;
  border: string;
  stripe: boolean;
  largeImages?: boolean;
}) {
  return (
    <>
      {line.section && (
        <tr className="border-b border-neutral-200">
          <td colSpan={m.columns.length} className={cn(pad, border, "font-semibold text-[var(--accent)]")}>
            {line.section}
          </td>
        </tr>
      )}
      <tr className={cn("border-b border-neutral-200 align-top", stripe && "bg-neutral-50")}>
        {m.columns.map((c) => (
          <td key={c.id} className={cn(pad, border, cellAlign(c), c.align === "right" && "tabular-nums")}>
            <LineCell col={c} line={line} largeImage={largeImages} />
          </td>
        ))}
      </tr>
    </>
  );
}

export function ItemCount({ m }: { m: SheetModel }) {
  return <div className="mt-2 text-right text-[0.92em] text-neutral-600">Total items / qty: {m.totalItems}</div>;
}

export function AmountInWords({ m }: { m: SheetModel }) {
  return (
    <div>
      <Label>Amount in words</Label>
      <div className="font-medium">{m.amountInWords}</div>
    </div>
  );
}

export function HsnSummary({ m, ruled }: { m: SheetModel; ruled?: boolean }) {
  if (m.hsnRows.length === 0) return null;
  const cell = cn("py-1 pr-2", ruled && "border border-neutral-300 px-2");
  return (
    <table className="w-full border-collapse text-[0.92em]">
      <thead>
        <tr className="border-y border-neutral-300 text-left text-neutral-500">
          <th className={cell}>HSN/SAC</th>
          <th className={cn(cell, "text-right")}>Taxable</th>
          {m.interstate ? (
            <th className={cn(cell, "text-right")}>IGST</th>
          ) : (
            <>
              <th className={cn(cell, "text-right")}>CGST</th>
              <th className={cn(cell, "text-right")}>SGST</th>
            </>
          )}
          {m.hasCess && <th className={cn(cell, "text-right")}>Cess</th>}
        </tr>
      </thead>
      <tbody>
        {m.hsnRows.map((r) => (
          <tr key={r.key} className="border-b border-neutral-200">
            <td className={cell}>
              {r.hsn} <span className="text-neutral-500">@ {r.rate}%</span>
            </td>
            <td className={cn(cell, "text-right tabular-nums")}>{r.taxable}</td>
            {m.interstate ? (
              <td className={cn(cell, "text-right tabular-nums")}>{r.igst}</td>
            ) : (
              <>
                <td className={cn(cell, "text-right tabular-nums")}>{r.cgst}</td>
                <td className={cn(cell, "text-right tabular-nums")}>{r.sgst}</td>
              </>
            )}
            {m.hasCess && <td className={cn(cell, "text-right tabular-nums")}>{r.cess}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function SumRow({ row, large }: { row: SumRowModel; large?: boolean }) {
  const value = row.negative ? `-${row.value}` : row.value;
  if (row.emphasis === "total") {
    return (
      <div
        className={cn(
          "flex justify-between border-y border-neutral-400 py-1.5 font-bold",
          large ? "text-[1.6em] text-[var(--accent)]" : "text-[1.17em]"
        )}
      >
        <span>{row.label}</span>
        <span className="tabular-nums">{value}</span>
      </div>
    );
  }
  return (
    <div className={cn("flex justify-between gap-4", row.emphasis === "due" ? "font-semibold" : "text-neutral-600")}>
      <span>{row.label}</span>
      <span className="tabular-nums text-neutral-900">{value}</span>
    </div>
  );
}

export function TotalsList({ m, large }: { m: SheetModel; large?: boolean }) {
  return (
    <div className="space-y-1">
      {m.totals.map((row, i) => (
        <SumRow key={`${i}-${row.label}`} row={row} large={large} />
      ))}
      {m.payments.map((p, i) => (
        <div key={`${i}-${p}`} className="text-right text-[0.83em] text-neutral-500">
          {p}
        </div>
      ))}
    </div>
  );
}

export function BankBlock({ m }: { m: SheetModel }) {
  if (!m.bank) return null;
  return (
    <div className="flex items-start gap-5">
      {m.bank.upi && (
        <div className="text-center">
          <Label>Pay using UPI</Label>
          <QRCodeSVG value={m.bank.upi} size={84} className="mt-1" />
        </div>
      )}
      <div>
        <Label>Bank details</Label>
        {m.bank.rows.map((r) => (
          <div key={r.label}>
            {r.label}: {r.value}
          </div>
        ))}
      </div>
    </div>
  );
}

export function NotesTerms({ m, className }: { m: SheetModel; className?: string }) {
  if (!m.notes && !m.terms) return null;
  return (
    <div className={cn("mt-6 grid grid-cols-2 gap-6 border-t border-neutral-300 pt-3", className)}>
      {m.notes && (
        <div>
          <Label>Notes</Label>
          <div className="whitespace-pre-line">{m.notes}</div>
        </div>
      )}
      {m.terms && (
        <div>
          <Label>Terms & conditions</Label>
          <div className="whitespace-pre-line">{m.terms}</div>
        </div>
      )}
    </div>
  );
}

export function Signatures({ m, className }: { m: SheetModel; className?: string }) {
  return (
    <div className={cn("mt-8 flex items-end", m.receiverSignature ? "justify-between" : "justify-end", className)}>
      {m.receiverSignature && (
        <div className="text-center">
          {m.receiverNote ? (
            <div className="max-w-[16em] text-left text-[0.92em] text-neutral-600">{m.receiverNote}</div>
          ) : null}
          <div className="h-[4em]" />
          <div className="border-t border-neutral-400 px-6 pt-1 text-neutral-600">
            Receiver&apos;s signature{m.receiverNote ? ", name & date" : ""}
          </div>
        </div>
      )}
      <div className="text-center">
        <div className="font-medium">{m.signatory}</div>
        {m.signatureUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.signatureUrl} alt="Signature" className="mx-auto my-1 h-[4em] max-w-48 object-contain" />
        ) : (
          <div className="h-[4em]" />
        )}
        <div className="border-t border-neutral-400 px-6 pt-1 text-neutral-600">Authorised signatory</div>
      </div>
    </div>
  );
}

export function FooterText({ m }: { m: SheetModel }) {
  if (!m.footerText) return null;
  return <div className="mt-6 border-t border-neutral-200 pt-2 text-center text-[0.92em] text-neutral-500">{m.footerText}</div>;
}

/** Words, HSN summary and bank on the left, totals on the right: the usual bottom half. */
export function SummarySplit({ m, totalsWidth = "16rem" }: { m: SheetModel; totalsWidth?: string }) {
  return (
    <div className="mt-4 grid gap-6" style={{ gridTemplateColumns: `1fr ${totalsWidth}` }}>
      <div className="space-y-3">
        <AmountInWords m={m} />
        <HsnSummary m={m} />
        <BankBlock m={m} />
      </div>
      <TotalsList m={m} />
    </div>
  );
}
