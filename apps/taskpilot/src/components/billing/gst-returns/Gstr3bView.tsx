"use client";

import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { gstStateLabel } from "@/lib/billing/gst-states";
import type { Gstr3b, TaxCells } from "@/lib/billing/gst-export/gstr3b";
import type { TaxHeads } from "@/lib/purchases/itc";
import { cn } from "@/lib/utils";
import { money } from "./Gstr1Tables";

const th = "px-3 py-2.5 font-semibold";
const td = "px-3 py-2.5";
const head =
  "border-b bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground [&_th]:whitespace-nowrap";
const num = cn(td, "text-right tabular-nums");

type Col = keyof TaxCells;
const ALL: Col[] = ["taxable", "igst", "cgst", "sgst", "cess"];
const TAX: Col[] = ["igst", "cgst", "sgst", "cess"];
const LABEL: Record<Col, string> = {
  taxable: "Total taxable value",
  igst: "IGST",
  cgst: "CGST",
  sgst: "SGST/UTGST",
  cess: "Cess",
};

/** A figure Billing cannot know, entered on the portal: shown as a dash. */
const Dash = () => <span className="text-muted-foreground">—</span>;

function Section({ id, title, note, children }: { id: string; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="break-inside-avoid">
      <h3 id={id} className="px-4 pb-1 pt-4 text-sm font-semibold">
        {title}
      </h3>
      {note && <p className="px-4 pb-2 text-xs text-muted-foreground">{note}</p>}
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}

function Table({ first, cols, children }: { first: string; cols: Col[]; children: ReactNode }) {
  return (
    <table className="w-full text-sm">
      <thead className={head}>
        <tr>
          <th className={th}>{first}</th>
          {cols.map((c) => (
            <th key={c} className={cn(th, "text-right")}>
              {LABEL[c]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y">{children}</tbody>
    </table>
  );
}

/** One row: `t` gives the figures, `only` which columns have one; `t` null means all come from the portal. */
function Row({
  label,
  hint,
  t,
  cols = ALL,
  only = cols,
  strong,
}: {
  label: string;
  hint?: string;
  t: TaxCells | null;
  cols?: Col[];
  only?: Col[];
  strong?: boolean;
}) {
  return (
    <tr className={cn(strong && "bg-muted/30 font-semibold")}>
      <td className={td}>
        <div className={cn(!strong && "font-medium")}>{label}</div>
        {hint && <div className="text-xs font-normal text-muted-foreground">{hint}</div>}
      </td>
      {cols.map((k) => (
        <td key={k} className={cn(num, t && t[k] < 0 && "text-destructive")}>
          {t && only.includes(k) ? money(t[k]) : <Dash />}
        </td>
      ))}
    </tr>
  );
}

const valueOnly = (taxable: number): TaxCells => ({ taxable, igst: 0, cgst: 0, sgst: 0, cess: 0 });
const taxOnly = (t: TaxHeads | undefined): TaxCells | null => (t ? { taxable: 0, ...t } : null);

/**
 * GSTR-3B laid out as the form on the portal, table by table: what Billing
 * works out from the sales (3.1, 3.2, 6.1) and purchases (3.1(d), 4), and
 * dashes where the figure comes from the portal itself.
 */
export function Gstr3bView({ r }: { r: Gstr3b }) {
  const o = r.outward;
  const itc = r.inward?.itc;
  const unregistered = r.interStateUnregistered.reduce(
    (s, p) => ({ taxable: s.taxable + p.taxable, igst: s.igst + p.igst }),
    { taxable: 0, igst: 0 }
  );
  return (
    <div className="divide-y">
      <Section id="g3b-31" title="3.1 Details of outward supplies and inward supplies liable to reverse charge">
        <Table first="Nature of supplies" cols={ALL}>
          <Row
            label="(a) Outward taxable supplies (other than zero rated, nil rated and exempted)"
            hint={
              r.reverseChargeTaxable !== 0
                ? `Includes ${money(r.reverseChargeTaxable)} on reverse charge, whose tax the buyer pays.`
                : undefined
            }
            t={o.taxable}
          />
          <Row label="(b) Outward taxable supplies (zero rated)" hint="Exports" t={o.zeroRated} only={["taxable", "igst", "cess"]} />
          <Row label="(c) Other outward supplies (nil rated, exempted)" t={valueOnly(o.nilExempt)} only={["taxable"]} />
          <Row
            label="(d) Inward supplies (liable to reverse charge)"
            hint={r.inward ? "From your purchase bills on reverse charge and imports of services" : "From your purchases"}
            t={r.inward ? o.inwardReverseCharge : null}
          />
          <Row label="(e) Non-GST outward supplies" t={valueOnly(o.nonGst)} only={["taxable"]} />
        </Table>
      </Section>

      <Section
        id="g3b-311"
        title="3.1.1 Details of supplies notified under section 9(5) of the CGST Act, 2017"
        note="Only for sales through an e-commerce operator (Swiggy, Zomato, Ola, Uber and the like). Billing's invoices are your own sales, so nothing goes here."
      >
        <Table first="Nature of supplies" cols={ALL}>
          <Row
            label="(i) Taxable supplies on which the electronic commerce operator pays tax u/s 9(5)"
            hint="To be filled by the e-commerce operator"
            t={null}
          />
          <Row
            label="(ii) Taxable supplies made by you through an e-commerce operator, on which it pays tax u/s 9(5)"
            t={valueOnly(0)}
            only={["taxable"]}
          />
        </Table>
      </Section>

      <Section
        id="g3b-32"
        title="3.2 Of the supplies in 3.1(a) and 3.1.1(i), inter-State supplies made to"
        note="The portal fills this from GSTR-1 and it cannot be edited there, so correct GSTR-1 if it is wrong."
      >
        <Table first="Nature of supplies" cols={["taxable", "igst"]}>
          <Row
            label="Unregistered persons"
            t={{ ...valueOnly(unregistered.taxable), igst: unregistered.igst }}
            cols={["taxable", "igst"]}
          />
          <Row
            label="Composition taxable persons"
            hint="Billing does not mark customers as composition dealers; the portal takes this from GSTR-1"
            t={null}
            cols={["taxable", "igst"]}
          />
          <Row label="UIN holders" hint="Embassies and UN bodies; the portal takes this from GSTR-1" t={null} cols={["taxable", "igst"]} />
        </Table>
        {r.interStateUnregistered.length > 0 && (
          <table className="w-full text-sm">
            <thead className={head}>
              <tr>
                <th className={th}>Unregistered, by place of supply</th>
                <th className={cn(th, "text-right")}>Total taxable value</th>
                <th className={cn(th, "text-right")}>IGST</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {r.interStateUnregistered.map((p) => (
                <tr key={p.pos}>
                  <td className={td}>{gstStateLabel(p.pos)}</td>
                  <td className={num}>{money(p.taxable)}</td>
                  <td className={num}>{money(p.igst)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section
        id="g3b-4"
        title="4. Eligible ITC"
        note={
          r.inward
            ? `From the purchase bills claimed in this period (${r.inward.counted} counted). Check it against GSTR-2B on the portal before filing: credit can only be claimed for bills your suppliers have filed.`
            : "Input tax credit comes from your purchases, which the portal fills from GSTR-2B."
        }
      >
        <Table first="Details" cols={TAX}>
          <tr className="bg-muted/20">
            <td colSpan={5} className={cn(td, "text-xs font-semibold uppercase tracking-wider text-muted-foreground")}>
              (A) ITC available (whether in full or part)
            </td>
          </tr>
          <Row label="(1) Import of goods" t={taxOnly(itc?.importGoods)} cols={TAX} />
          <Row label="(2) Import of services" t={taxOnly(itc?.importServices)} cols={TAX} />
          <Row label="(3) Inward supplies liable to reverse charge (other than 1 and 2)" t={taxOnly(itc?.reverseCharge)} cols={TAX} />
          <Row label="(4) Inward supplies from ISD" t={taxOnly(itc?.isd)} cols={TAX} />
          <Row label="(5) All other ITC" t={taxOnly(itc?.others)} cols={TAX} />
          <tr className="bg-muted/20">
            <td colSpan={5} className={cn(td, "text-xs font-semibold uppercase tracking-wider text-muted-foreground")}>
              (B) ITC reversed
            </td>
          </tr>
          <Row
            label="(1) As per rules 38, 42 and 43 of CGST Rules and section 17(5)"
            hint={itc ? "Bills marked blocked under section 17(5)" : undefined}
            t={taxOnly(itc?.reversed)}
            cols={TAX}
          />
          <Row label="(2) Others" t={null} cols={TAX} />
          <Row label="(C) Net ITC available (A) − (B)" t={taxOnly(itc?.net)} cols={TAX} strong />
          <tr className="bg-muted/20">
            <td colSpan={5} className={cn(td, "text-xs font-semibold uppercase tracking-wider text-muted-foreground")}>
              (D) Other details
            </td>
          </tr>
          <Row label="(1) ITC reclaimed which was reversed under Table 4(B)(2) in an earlier tax period" t={null} cols={TAX} />
          <Row label="(2) Ineligible ITC under section 16(4) and ITC restricted due to PoS rules" t={null} cols={TAX} />
        </Table>
      </Section>

      <Section
        id="g3b-5"
        title="5. Values of exempt, nil-rated and non-GST inward supplies"
        note="From your purchase bills dated in the period: items at 0% (nil-rated or exempt) and items marked non-GST. Purchases from composition dealers are not told apart, so add them on the portal."
      >
        <table className="w-full text-sm">
          <thead className={head}>
            <tr>
              <th className={th}>Nature of supplies</th>
              <th className={cn(th, "text-right")}>Inter-State supplies</th>
              <th className={cn(th, "text-right")}>Intra-State supplies</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {(
              [
                ["From a supplier under composition scheme, exempt and nil rated supply", r.inward?.exemptInward.nilExempt],
                ["Non-GST supply", r.inward?.exemptInward.nonGst],
              ] as const
            ).map(([label, v]) => (
              <tr key={label}>
                <td className={cn(td, "font-medium")}>{label}</td>
                <td className={num}>{v ? money(v.inter) : <Dash />}</td>
                <td className={num}>{v ? money(v.intra) : <Dash />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section
        id="g3b-51"
        title="5.1 Interest and late fee"
        note="Worked out by the portal when you file after the due date (the 20th of the next month, or the 22nd or 24th under QRMP)."
      >
        <Table first="Description" cols={TAX}>
          <Row label="System computed interest" t={null} cols={TAX} />
          <Row label="Interest paid" t={null} cols={TAX} />
          <Row label="Late fee" t={null} cols={TAX} />
        </Table>
      </Section>

      <section aria-labelledby="g3b-61" className="break-inside-avoid p-4">
        <h3 id="g3b-61" className="text-sm font-semibold">
          6.1 Payment of tax: tax on outward supplies, before ITC
        </h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-5">
          {(
            [
              ["IGST", r.payable.igst],
              ["CGST", r.payable.cgst],
              ["SGST/UTGST", r.payable.sgst],
              ["Cess", r.payable.cess],
              ["Total", r.payable.total],
            ] as const
          ).map(([label, v]) => (
            <div key={label} className={cn("rounded-lg border p-3", label === "Total" && "bg-muted/40")}>
              <div className="text-xs text-muted-foreground">{label}</div>
              <div className="mt-1 text-lg font-semibold tabular-nums">{money(v)}</div>
            </div>
          ))}
        </div>
        {r.setOff ? (
          <>
            <h4 className="mt-5 text-sm font-semibold">Cash to pay after ITC</h4>
            <p className="text-xs text-muted-foreground">
              Net ITC set off in the order the law requires (IGST credit first), plus the reverse-charge tax in 3.1(d),
              which is paid in cash.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-5">
              {(
                [
                  ["IGST", r.setOff.cash.igst],
                  ["CGST", r.setOff.cash.cgst],
                  ["SGST/UTGST", r.setOff.cash.sgst],
                  ["Cess", r.setOff.cash.cess],
                  ["Total cash", r.setOff.cash.total],
                ] as const
              ).map(([label, v]) => (
                <div
                  key={label}
                  className={cn("rounded-lg border p-3", label === "Total cash" && "border-primary/40 bg-primary/5")}
                >
                  <div className="text-xs text-muted-foreground">{label}</div>
                  <div className="mt-1 text-lg font-semibold tabular-nums">{money(v)}</div>
                </div>
              ))}
            </div>
            {r.setOff.carryForward.igst + r.setOff.carryForward.cgst + r.setOff.carryForward.sgst + r.setOff.carryForward.cess >
              0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                ITC left to carry forward: IGST {money(r.setOff.carryForward.igst)}, CGST {money(r.setOff.carryForward.cgst)},
                SGST {money(r.setOff.carryForward.sgst)}, cess {money(r.setOff.carryForward.cess)}.
              </p>
            )}
            <p className="mt-3 flex gap-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              An indication for planning the payment: the portal works out the final set-off, with any credit already in
              your ledger.
            </p>
          </>
        ) : (
          <p className="mt-3 flex gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            The cash to pay is this tax less the ITC you claim in table 4, plus any reverse-charge tax in 3.1(d).
          </p>
        )}
      </section>
    </div>
  );
}
