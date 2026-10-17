/**
 * The fifteen base layouts. Each arranges the shared blocks its own way; what
 * prints inside a block is the sheet model's, so every option works on every
 * layout.
 */

import type { ComponentType } from "react";
import type { BaseTemplateId } from "@/lib/billing/templates";
import {
  AmountInWords,
  BankBlock,
  FooterText,
  HsnSummary,
  ItemCount,
  Label,
  LineTable,
  MetaGrid,
  MetaStrip,
  Notice,
  NotesTerms,
  PartiesRow,
  PartiesStack,
  PartyBlock,
  SellerBlock,
  Signatures,
  SummarySplit,
  TitleBlock,
  TotalsList,
} from "./blocks";
import { InvoiceSheet } from "./InvoiceSheet";
import type { SheetModel } from "./model";

export interface LayoutProps {
  m: SheetModel;
}

/** Notes, signatures and footer: how almost every layout ends. */
function Closing({ m }: LayoutProps) {
  return (
    <>
      <NotesTerms m={m} />
      <Signatures m={m} />
      <FooterText m={m} />
    </>
  );
}

function ClassicHeader({ m, compact }: LayoutProps & { compact?: boolean }) {
  return (
    <div className={`flex items-start justify-between gap-6 border-b border-neutral-300 ${compact ? "pb-2" : "pb-4"}`}>
      <SellerBlock m={m} />
      <TitleBlock m={m} />
    </div>
  );
}

function ClassicParties({ m, compact }: LayoutProps & { compact?: boolean }) {
  return (
    <div className={`grid grid-cols-2 gap-6 border-b border-neutral-300 ${compact ? "py-2" : "py-4"}`}>
      <PartiesStack m={m} />
      <MetaGrid rows={m.meta} />
    </div>
  );
}

export function ClassicLayout({ m }: LayoutProps) {
  return (
    <InvoiceSheet m={m} header={<ClassicHeader m={m} />}>
      <ClassicParties m={m} />
      <Notice m={m} />
      <div className="mt-4">
        <LineTable m={m} />
      </div>
      <ItemCount m={m} />
      <SummarySplit m={m} />
      <Closing m={m} />
    </InvoiceSheet>
  );
}

export function CompactLayout({ m }: LayoutProps) {
  return (
    <InvoiceSheet m={m} header={<ClassicHeader m={m} compact />}>
      <ClassicParties m={m} compact />
      <Notice m={m} />
      <div className="mt-2">
        <LineTable m={m} dense />
      </div>
      <ItemCount m={m} />
      <SummarySplit m={m} totalsWidth="14rem" />
      <NotesTerms m={m} className="mt-3" />
      <Signatures m={m} className="mt-4" />
      <FooterText m={m} />
    </InvoiceSheet>
  );
}

export function ModernLayout({ m }: LayoutProps) {
  return (
    <InvoiceSheet
      m={m}
      header={
        <div className="flex items-start justify-between gap-6 rounded-lg bg-[var(--accent)] p-5 text-white">
          <SellerBlock m={m} inverted />
          <TitleBlock m={m} inverted />
        </div>
      }
    >
      <div className="grid grid-cols-[2fr_1fr] gap-6 py-4">
        <PartiesRow m={m} />
        <MetaGrid rows={m.meta} />
      </div>
      <Notice m={m} />
      <div className="mt-2">
        <LineTable m={m} header="plain" />
      </div>
      <ItemCount m={m} />
      <SummarySplit m={m} />
      <Closing m={m} />
    </InvoiceSheet>
  );
}

export function VintageLayout({ m }: LayoutProps) {
  return (
    <InvoiceSheet
      m={m}
      className="font-serif"
      header={
        <div className="space-y-3 pb-4">
          <div className="border-y-4 border-double border-[var(--accent)] py-2">
            <TitleBlock m={m} align="center" titleClassName="text-[1.6em] text-[var(--accent)]" />
          </div>
          <SellerBlock m={m} align="center" />
        </div>
      }
    >
      <div className="grid grid-cols-[2fr_1fr] gap-4">
        <PartiesRow m={m} boxed className="gap-4" />
        <div className="border border-neutral-400 p-3">
          <MetaGrid rows={m.meta} />
        </div>
      </div>
      <Notice m={m} />
      <div className="mt-4">
        <LineTable m={m} ruled />
      </div>
      <ItemCount m={m} />
      <div className="mt-4 grid grid-cols-[1fr_16rem] border border-neutral-400">
        <div className="space-y-3 border-r border-neutral-400 p-3">
          <AmountInWords m={m} />
          <HsnSummary m={m} ruled />
          <BankBlock m={m} />
        </div>
        <div className="p-3">
          <TotalsList m={m} />
        </div>
      </div>
      <Closing m={m} />
    </InvoiceSheet>
  );
}

export function MrpDiscountLayout({ m }: LayoutProps) {
  return (
    <InvoiceSheet
      m={m}
      header={
        <div className="flex items-start justify-between gap-6 border-b-2 border-[var(--accent)] pb-4">
          <SellerBlock m={m} />
          <TitleBlock m={m} titleClassName="text-[var(--accent)]" />
        </div>
      }
    >
      <ClassicParties m={m} />
      <Notice m={m} />
      <div className="mt-4">
        <LineTable m={m} header="accent" />
      </div>
      <ItemCount m={m} />
      <SummarySplit m={m} />
      <Closing m={m} />
    </InvoiceSheet>
  );
}

function ElegantFrame({ m, largeImages }: LayoutProps & { largeImages?: boolean }) {
  return (
    <InvoiceSheet
      m={m}
      header={
        <div className="pb-4">
          <SellerBlock m={m} align="center" nameClassName="text-[2em] font-light uppercase tracking-[0.15em]" />
          <div className="mt-4 flex items-end justify-between gap-6 border-y border-neutral-200 py-3">
            <TitleBlock m={m} align="left" titleClassName="text-[1em] font-medium uppercase tracking-[0.3em]" />
            <MetaGrid rows={m.meta} />
          </div>
        </div>
      }
    >
      <PartiesRow m={m} className="border-b border-neutral-200 pb-4" />
      <Notice m={m} />
      <div className="mt-4">
        <LineTable m={m} header="plain" largeImages={largeImages} />
      </div>
      <ItemCount m={m} />
      <div className="mt-4 grid grid-cols-[1fr_18rem] gap-6">
        <div className="space-y-3">
          <AmountInWords m={m} />
          <HsnSummary m={m} />
          <BankBlock m={m} />
        </div>
        <div className="border-l border-neutral-200 pl-4">
          <TotalsList m={m} />
        </div>
      </div>
      <Closing m={m} />
    </InvoiceSheet>
  );
}

export function ElegantLayout({ m }: LayoutProps) {
  return <ElegantFrame m={m} />;
}

export function ElegantImagesLayout({ m }: LayoutProps) {
  return <ElegantFrame m={m} largeImages />;
}

export function ServiceLayout({ m }: LayoutProps) {
  return (
    <InvoiceSheet m={m} header={<ClassicHeader m={m} />}>
      <ClassicParties m={m} />
      <Notice m={m} />
      <div className="mt-4">
        <LineTable m={m} header="plain" />
      </div>
      <div className="mt-4 grid grid-cols-[1fr_16rem] gap-6">
        <div className="space-y-3">
          <AmountInWords m={m} />
          <HsnSummary m={m} />
          <BankBlock m={m} />
        </div>
        <TotalsList m={m} />
      </div>
      <Closing m={m} />
    </InvoiceSheet>
  );
}

export function Service2Layout({ m }: LayoutProps) {
  return (
    <InvoiceSheet
      m={m}
      header={
        <div className="flex items-start justify-between gap-6 border-b-2 border-[var(--accent)] pb-4">
          <TitleBlock m={m} align="left" titleClassName="text-[1.8em] text-[var(--accent)]" />
          <SellerBlock m={m} />
        </div>
      }
    >
      <MetaStrip rows={m.meta} />
      <PartiesRow m={m} className="py-4" />
      <Notice m={m} />
      <div className="mt-2">
        <LineTable m={m} header="muted" />
      </div>
      <SummarySplit m={m} />
      <Closing m={m} />
    </InvoiceSheet>
  );
}

export function LandscapeLayout({ m }: LayoutProps) {
  return (
    <InvoiceSheet
      m={m}
      header={
        <div className="grid grid-cols-[1.2fr_2fr_1fr] gap-6 border-b border-neutral-300 pb-4">
          <SellerBlock m={m} />
          <PartiesRow m={m} />
          <TitleBlock m={m} />
        </div>
      }
    >
      <MetaStrip rows={m.meta} />
      <Notice m={m} />
      <div className="mt-3">
        <LineTable m={m} header="accent" />
      </div>
      <ItemCount m={m} />
      <div className="mt-4 grid grid-cols-[1fr_1.4fr_18rem] gap-6">
        <div className="space-y-3">
          <AmountInWords m={m} />
          <BankBlock m={m} />
        </div>
        <HsnSummary m={m} />
        <TotalsList m={m} />
      </div>
      <Closing m={m} />
    </InvoiceSheet>
  );
}

export function EvergreenLayout({ m }: LayoutProps) {
  return (
    <InvoiceSheet
      m={m}
      header={
        <div className="rounded-md bg-[var(--accent)] px-4 py-3 text-white">
          <TitleBlock m={m} align="left" inverted />
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-4 py-4">
        <div className="rounded-md border border-neutral-200 p-3">
          <Label className="mb-1">From</Label>
          <SellerBlock m={m} />
        </div>
        <div className="rounded-md border border-neutral-200 p-3">
          <PartiesStack m={m} />
        </div>
      </div>
      <MetaStrip rows={m.meta} />
      <Notice m={m} />
      <div className="mt-3">
        <LineTable m={m} header="accent" />
      </div>
      <ItemCount m={m} />
      <SummarySplit m={m} />
      <Closing m={m} />
    </InvoiceSheet>
  );
}

export function BillShipLayout({ m }: LayoutProps) {
  const shipTo = m.shipTo ?? { heading: "Ship to", name: "Same as bill to", lines: [], gstin: null };
  const columns = [m.billTo, shipTo, ...(m.dispatchFrom ? [m.dispatchFrom] : [])];
  return (
    <InvoiceSheet m={m} header={<ClassicHeader m={m} />}>
      <div
        className="grid gap-4 py-4"
        style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
      >
        {columns.map((p) => (
          <div key={p.heading} className="rounded-md border border-neutral-300 p-3">
            <PartyBlock party={p} />
          </div>
        ))}
      </div>
      <MetaStrip rows={m.meta} />
      <Notice m={m} />
      <div className="mt-3">
        <LineTable m={m} />
      </div>
      <ItemCount m={m} />
      <SummarySplit m={m} />
      <Closing m={m} />
    </InvoiceSheet>
  );
}

export function LegendLayout({ m }: LayoutProps) {
  return (
    <InvoiceSheet
      m={m}
      header={
        <div className="flex items-start justify-between gap-6 border-b-2 border-[var(--accent)] pb-4">
          <SellerBlock m={m} />
          <TitleBlock m={m} />
        </div>
      }
    >
      <ClassicParties m={m} />
      <Notice m={m} />
      <div className="mt-4">
        <LineTable m={m} />
      </div>
      <ItemCount m={m} />
      <div className="mt-4 grid grid-cols-[1fr_16rem] overflow-hidden rounded-md border-2 border-[var(--accent)]">
        <div className="space-y-3 p-3">
          <AmountInWords m={m} />
          <HsnSummary m={m} />
        </div>
        <div className="border-l-2 border-[var(--accent)] bg-neutral-50 p-3">
          <TotalsList m={m} />
        </div>
      </div>
      <div className="mt-4">
        <BankBlock m={m} />
      </div>
      <Closing m={m} />
    </InvoiceSheet>
  );
}

export function GenzLayout({ m }: LayoutProps) {
  return (
    <InvoiceSheet
      m={m}
      header={
        <div className="flex items-start justify-between gap-6 pb-4">
          <TitleBlock
            m={m}
            align="left"
            titleClassName="text-[3em] font-black leading-none tracking-tight text-[var(--accent)]"
          />
          <SellerBlock m={m} />
        </div>
      }
    >
      <div className="grid grid-cols-[2fr_1fr] gap-6 rounded-lg bg-neutral-50 p-4">
        <PartiesRow m={m} />
        <MetaGrid rows={m.meta} />
      </div>
      <Notice m={m} />
      <div className="mt-4">
        <LineTable m={m} header="plain" />
      </div>
      <ItemCount m={m} />
      <div className="mt-4">
        <TotalsList m={m} large />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-6">
        <div className="space-y-3">
          <AmountInWords m={m} />
          <HsnSummary m={m} />
        </div>
        <BankBlock m={m} />
      </div>
      <Closing m={m} />
    </InvoiceSheet>
  );
}

export function ProfessionalLayout({ m }: LayoutProps) {
  return (
    <InvoiceSheet
      m={m}
      header={
        <div className="border-b-4 border-[var(--accent)] pb-3">
          <SellerBlock m={m} align="center" />
        </div>
      }
    >
      <div className="flex items-start justify-between gap-6 border-b border-neutral-300 py-3">
        <TitleBlock m={m} align="left" />
        <MetaGrid rows={m.meta} />
      </div>
      <PartiesRow m={m} className="border-b border-neutral-300 py-4" />
      <Notice m={m} />
      <div className="mt-4">
        <LineTable m={m} />
      </div>
      <ItemCount m={m} />
      <div className="mt-4 grid grid-cols-[1fr_16rem] gap-6">
        <div className="space-y-3">
          <AmountInWords m={m} />
          <HsnSummary m={m} />
        </div>
        <TotalsList m={m} />
      </div>
      <NotesTerms m={m} />
      <div className="mt-6 grid grid-cols-2 items-end gap-6 border-t border-neutral-300 pt-4">
        <BankBlock m={m} />
        <Signatures m={m} className="mt-0" />
      </div>
      <FooterText m={m} />
    </InvoiceSheet>
  );
}

export const LAYOUTS: Record<BaseTemplateId, ComponentType<LayoutProps>> = {
  modern: ModernLayout,
  vintage: VintageLayout,
  mrp_discount: MrpDiscountLayout,
  elegant: ElegantLayout,
  service: ServiceLayout,
  landscape: LandscapeLayout,
  evergreen: EvergreenLayout,
  elegant_images: ElegantImagesLayout,
  classic: ClassicLayout,
  compact: CompactLayout,
  bill_ship: BillShipLayout,
  legend: LegendLayout,
  service_2: Service2Layout,
  genz: GenzLayout,
  professional: ProfessionalLayout,
};
