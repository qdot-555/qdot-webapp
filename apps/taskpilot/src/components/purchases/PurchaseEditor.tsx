"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { formatCurrency } from "@/lib/format-currency";
import { gstStateLabel, gstStateOptions } from "@/lib/billing/gst-states";
import { todayIst } from "@/lib/billing/types";
import { TAX_RATE_OPTIONS } from "@/lib/tax-rates";
import { computePurchase, isInterstatePurchase } from "@/lib/purchases/compute";
import {
  ITC_CHOICES,
  ITC_LABEL,
  PURCHASE_KIND_LABEL,
  PURCHASE_KINDS,
  PURCHASE_SUPPLY_LABEL,
  PURCHASE_SUPPLY_TYPES,
  fpOf,
  type ItcChoice,
  type PurchaseBill,
  type PurchaseKind,
  type PurchaseSupplyType,
} from "@/lib/purchases/types";
import { cn } from "@/lib/utils";
import {
  purchaseKeys,
  usePurchases,
  useVendors,
  type PurchaseRegistration,
} from "./hooks";

interface EditorLine {
  key: string;
  name: string;
  hsn: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  priceIncludesTax: boolean;
  discountPercent: string;
  taxRate: string;
  cessRate: string;
  /** At 0%: "" (nil-rated or exempt) or non_gst, for GSTR-3B table 5. */
  gstTreatment: "" | "nil" | "exempt" | "non_gst";
  /** ISD credit only: the tax as distributed. */
  igst: string;
  cgst: string;
  sgst: string;
  cess: string;
}

let seq = 0;
const lineKey = () => `l${++seq}`;
const blankLine = (taxRate = "18"): EditorLine => ({
  key: lineKey(),
  name: "",
  hsn: "",
  unit: "",
  quantity: "1",
  unitPrice: "",
  priceIncludesTax: false,
  discountPercent: "0",
  taxRate,
  cessRate: "0",
  gstTreatment: "",
  igst: "",
  cgst: "",
  sgst: "",
  cess: "",
});

const OTHER_VENDOR = "__other__";
const num = (v: string) =>
  v.trim() === "" || !Number.isFinite(Number(v.replace(/,/g, "")))
    ? "0"
    : v.replace(/,/g, "");
/** "102026" ⇄ "2026-10" for a month input. */
const fpToMonth = (fp: string) => `${fp.slice(2)}-${fp.slice(0, 2)}`;
const monthToFp = (m: string) => `${m.slice(5, 7)}${m.slice(0, 4)}`;

const field = "space-y-1.5";
const selectClass =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Record or edit a bill from a supplier, or a note from one. */
export function PurchaseEditor({
  existing,
  registrations,
  companyStateCode,
}: {
  existing?: PurchaseBill;
  registrations: PurchaseRegistration[];
  companyStateCode: string | null;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const vendorsQuery = useVendors();
  const vendors = (vendorsQuery.data?.vendors ?? []).filter(
    (v) => v.isActive || v.id === existing?.vendorId,
  );

  const [kind, setKind] = useState<PurchaseKind>(existing?.kind ?? "bill");
  const [vendorId, setVendorId] = useState<string>(
    existing ? (existing.vendorId ?? OTHER_VENDOR) : "",
  );
  const [vendorName, setVendorName] = useState(existing?.vendor.name ?? "");
  const [vendorGstin, setVendorGstin] = useState(existing?.vendor.gstin ?? "");
  const [vendorState, setVendorState] = useState(
    existing?.vendor.stateCode ?? "",
  );
  const [vendorAddress, setVendorAddress] = useState(
    existing?.vendor.address ?? "",
  );
  const [vendorPhone, setVendorPhone] = useState(existing?.vendor.phone ?? "");
  const [billNumber, setBillNumber] = useState(existing?.billNumber ?? "");
  const [billDate, setBillDate] = useState(existing?.billDate ?? todayIst());
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? "");
  const firstGstin = registrations[0]?.gstin ?? "";
  const [gstin, setGstin] = useState(
    existing ? (existing.gstin ?? "") : firstGstin,
  );
  const ourState =
    registrations.find((r) => r.gstin === gstin)?.stateCode ??
    companyStateCode ??
    "";
  const [placeOfSupply, setPlaceOfSupply] = useState(
    existing?.placeOfSupply ?? ourState,
  );
  const [supplyType, setSupplyType] = useState<PurchaseSupplyType>(
    existing?.supplyType ?? "regular",
  );
  const [reverseCharge, setReverseCharge] = useState(
    existing?.reverseCharge ?? false,
  );
  const [itc, setItc] = useState<ItcChoice>(
    existing?.itc ?? (registrations.length ? "eligible" : "not_claimed"),
  );
  const [itcMonth, setItcMonth] = useState(
    existing ? fpToMonth(existing.itcPeriod) : "",
  );
  const [adjustsBillId, setAdjustsBillId] = useState(
    existing?.adjustsBillId ?? "",
  );
  const [roundOff, setRoundOff] = useState(
    existing ? Number(existing.roundOff) !== 0 : true,
  );
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [lines, setLines] = useState<EditorLine[]>(() =>
    existing?.lines.length
      ? existing.lines.map((l) => ({
          key: lineKey(),
          name: l.name,
          hsn: l.hsn ?? "",
          unit: l.unit ?? "",
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          priceIncludesTax: l.priceIncludesTax,
          discountPercent: l.discountPercent,
          taxRate: l.taxRate,
          cessRate: l.cessRate,
          gstTreatment:
            l.gstTreatment === "nil" ||
            l.gstTreatment === "exempt" ||
            l.gstTreatment === "non_gst"
              ? l.gstTreatment
              : "",
          igst: existing.supplyType === "isd" ? l.igst : "",
          cgst: existing.supplyType === "isd" ? l.cgst : "",
          sgst: existing.supplyType === "isd" ? l.sgst : "",
          cess: existing.supplyType === "isd" ? l.cess : "",
        }))
      : [blankLine()],
  );
  const [saving, setSaving] = useState<null | "draft" | "active">(null);
  const [error, setError] = useState<string | null>(null);

  // The supplier's bills, for a note to be against.
  const savedVendor = !!vendorId && vendorId !== OTHER_VENDOR;
  const billsQuery = usePurchases(
    { kind: "bill", vendorId, fy: "" },
    kind !== "bill" && savedVendor,
  );
  const billOptions = (kind !== "bill" ? (billsQuery.data?.bills ?? []) : [])
    .filter((b) => b.id !== existing?.id)
    .map((b) => ({
      value: b.id,
      label: `${b.billNumber} · ${b.billDate.split("-").reverse().join("-")} · ${formatCurrency(b.total)}`,
    }));

  const pickVendor = (id: string) => {
    setVendorId(id);
    // A note is against one of this supplier's bills, not the last one's.
    if (id !== vendorId) setAdjustsBillId("");
    if (id === OTHER_VENDOR) return;
    const v = vendors.find((x) => x.id === id);
    if (!v) return;
    setVendorName(v.name);
    setVendorGstin(v.gstin ?? "");
    setVendorState(v.gstin?.slice(0, 2) ?? "");
    setVendorAddress(v.address ?? "");
    setVendorPhone(v.phoneNumber ?? "");
  };

  const vendor = {
    name: vendorName.trim(),
    gstin: vendorGstin.trim().toUpperCase() || null,
    stateCode: vendorState || vendorGstin.trim().slice(0, 2) || null,
    address: vendorAddress.trim() || null,
    phone: vendorPhone.trim() || null,
  };
  const computed = useMemo(
    () =>
      computePurchase({
        supplyType,
        vendor,
        placeOfSupply: placeOfSupply || "00",
        reverseCharge: supplyType === "regular" && reverseCharge,
        roundOff,
        lines: lines.map((l) => ({
          name: l.name,
          hsn: l.hsn || null,
          unit: l.unit || null,
          quantity: num(l.quantity),
          unitPrice: num(l.unitPrice),
          priceIncludesTax: l.priceIncludesTax,
          discountPercent: num(l.discountPercent),
          taxRate: num(l.taxRate),
          cessRate: num(l.cessRate),
          gstTreatment: l.gstTreatment || null,
          igst: num(l.igst),
          cgst: num(l.cgst),
          sgst: num(l.sgst),
          cess: num(l.cess),
        })),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      supplyType,
      vendor.gstin,
      vendor.stateCode,
      placeOfSupply,
      reverseCharge,
      roundOff,
      lines,
    ],
  );
  const isd = supplyType === "isd";
  const interstate = isInterstatePurchase(supplyType, vendor, placeOfSupply);
  const t = computed.totals;
  const taxTotal =
    Number(t.igstTotal) +
    Number(t.cgstTotal) +
    Number(t.sgstTotal) +
    Number(t.cessTotal);

  const update = (key: string, patch: Partial<EditorLine>) =>
    setLines((cur) => cur.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const save = async (status: "draft" | "active") => {
    setError(null);
    if (!vendorId)
      return setError(
        "Pick the supplier, or choose “Another supplier” and type it.",
      );
    const body = {
      kind,
      status,
      vendorId: vendorId === OTHER_VENDOR ? null : vendorId,
      vendor,
      billNumber,
      billDate,
      dueDate:
        kind === "bill" && supplyType !== "isd" && dueDate ? dueDate : null,
      gstin: gstin || null,
      placeOfSupply,
      reverseCharge: supplyType === "regular" && reverseCharge,
      supplyType,
      itc,
      itcPeriod: itcMonth ? monthToFp(itcMonth) : null,
      adjustsBillId: kind === "bill" ? null : adjustsBillId || null,
      roundOff,
      notes: notes || null,
      lines: lines.map((l) => ({
        name: l.name,
        hsn: l.hsn || null,
        unit: l.unit || null,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        priceIncludesTax: l.priceIncludesTax,
        discountPercent: l.discountPercent || "0",
        taxRate: isd ? "0" : l.taxRate,
        cessRate: isd ? "0" : l.cessRate || "0",
        gstTreatment:
          !isd && Number(l.taxRate) === 0 ? l.gstTreatment || null : null,
        ...(isd
          ? {
              quantity: "1",
              unitPrice: "0",
              discountPercent: "0",
              igst: num(l.igst),
              cgst: num(l.cgst),
              sgst: num(l.sgst),
              cess: num(l.cess),
            }
          : {}),
      })),
    };
    setSaving(status);
    try {
      const res = existing
        ? await apiClient.put<{ id: string }>(
            API.BILLING_PURCHASE(existing.id),
            body,
            "Could not save the bill",
          )
        : await apiClient.post<{ id: string }>(
            API.BILLING_PURCHASES(),
            body,
            "Could not save the bill",
          );
      await qc.invalidateQueries({ queryKey: purchaseKeys.all });
      toast.success(
        status === "draft"
          ? "Saved as draft"
          : existing
            ? "Bill updated"
            : "Purchase recorded",
      );
      router.push(`/billing/purchases/${existing?.id ?? res.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the bill.");
    } finally {
      setSaving(null);
    }
  };

  const vendorOptions = [
    ...vendors.map((v) => ({
      value: v.id,
      label: v.gstin ? `${v.name} · ${v.gstin}` : v.name,
      keywords: [v.gstin ?? ""],
    })),
    { value: OTHER_VENDOR, label: "Another supplier (type the details)" },
  ];
  const stateOptions = gstStateOptions();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          {existing ? `Edit ${existing.billNumber}` : "Record a purchase"}
        </h2>
        <div
          className="flex gap-1 rounded-lg border bg-muted/30 p-1"
          role="radiogroup"
          aria-label="What is it"
        >
          {PURCHASE_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium",
                kind === k
                  ? "bg-background shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {k === "bill"
                ? "Bill"
                : k === "credit_note"
                  ? "Credit note"
                  : "Debit note"}
            </button>
          ))}
        </div>
      </div>

      <section className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-2">
        <div className={cn(field, "md:col-span-2")}>
          <Label>Supplier</Label>
          <SearchableSelect
            value={vendorId}
            onValueChange={pickVendor}
            options={vendorOptions}
            placeholder={
              vendorsQuery.isLoading ? "Loading suppliers…" : "Pick a supplier"
            }
            searchPlaceholder="Name or GSTIN…"
            aria-label="Supplier"
          />
          <p className="text-xs text-muted-foreground">
            Suppliers come from{" "}
            <Link href="/settings/vendor" className="underline">
              Settings → Vendor
            </Link>
            . A supplier not there can be typed below.
          </p>
        </div>
        {vendorId && (
          <>
            <div className={field}>
              <Label htmlFor="v-name">Supplier name</Label>
              <Input
                id="v-name"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
              />
            </div>
            <div className={field}>
              <Label htmlFor="v-gstin">Supplier GSTIN</Label>
              <Input
                id="v-gstin"
                value={vendorGstin}
                onChange={(e) => {
                  const v = e.target.value.toUpperCase();
                  setVendorGstin(v);
                  if (/^\d{2}/.test(v)) setVendorState(v.slice(0, 2));
                }}
                placeholder="Leave empty if unregistered"
                className="font-mono"
                maxLength={15}
              />
            </div>
            <div className={field}>
              <Label>Supplier State</Label>
              <SearchableSelect
                value={vendorState}
                onValueChange={setVendorState}
                options={stateOptions}
                aria-label="Supplier State"
              />
            </div>
            <div className={field}>
              <Label htmlFor="v-phone">Phone</Label>
              <Input
                id="v-phone"
                value={vendorPhone}
                onChange={(e) => setVendorPhone(e.target.value)}
              />
            </div>
          </>
        )}
      </section>

      <section className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-3">
        <div className={field}>
          <Label htmlFor="b-no">
            {kind === "bill" ? "Supplier's bill number" : "Note number"}
          </Label>
          <Input
            id="b-no"
            value={billNumber}
            onChange={(e) => setBillNumber(e.target.value)}
            placeholder="As printed on it"
          />
        </div>
        <div className={field}>
          <Label htmlFor="b-date">
            {kind === "bill" ? "Bill date" : "Note date"}
          </Label>
          <Input
            id="b-date"
            type="date"
            value={billDate}
            onChange={(e) => setBillDate(e.target.value)}
          />
        </div>
        {kind === "bill" && supplyType === "isd" ? null : kind === "bill" ? (
          <div className={field}>
            <Label htmlFor="b-due">Pay by</Label>
            <Input
              id="b-due"
              type="date"
              value={dueDate}
              min={billDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
        ) : (
          <div className={field}>
            <Label>Against bill</Label>
            <SearchableSelect
              value={adjustsBillId}
              onValueChange={setAdjustsBillId}
              options={billOptions}
              placeholder={
                savedVendor ? "Pick the bill" : "Pick a saved supplier first"
              }
              emptyText="No bills from this supplier"
              aria-label="Against bill"
            />
          </div>
        )}
      </section>

      <section className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-3">
        <div className={field}>
          <Label htmlFor="b-gstin">Billed to (your GSTIN)</Label>
          <select
            id="b-gstin"
            className={selectClass}
            value={gstin}
            onChange={(e) => {
              setGstin(e.target.value);
              const s = registrations.find(
                (r) => r.gstin === e.target.value,
              )?.stateCode;
              if (s) setPlaceOfSupply(s);
            }}
          >
            {registrations.map((r) => (
              <option key={r.gstin} value={r.gstin}>
                {r.label}
              </option>
            ))}
            <option value="">Not registered / no GSTIN</option>
          </select>
        </div>
        <div className={field}>
          <Label>Place of supply</Label>
          <SearchableSelect
            value={placeOfSupply}
            onValueChange={setPlaceOfSupply}
            options={stateOptions}
            aria-label="Place of supply"
          />
          <p className="text-xs text-muted-foreground">
            {isd
              ? "As the ISD document states the tax"
              : interstate
                ? "Inter-State: IGST"
                : "Within the State: CGST + SGST"}
          </p>
        </div>
        <div className={field}>
          <Label htmlFor="b-supply">Type of purchase</Label>
          <select
            id="b-supply"
            className={selectClass}
            value={supplyType}
            onChange={(e) =>
              setSupplyType(e.target.value as PurchaseSupplyType)
            }
          >
            {PURCHASE_SUPPLY_TYPES.map((s) => (
              <option key={s} value={s}>
                {PURCHASE_SUPPLY_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        <div className={field}>
          <Label htmlFor="b-itc">Input tax credit</Label>
          <select
            id="b-itc"
            className={selectClass}
            value={itc}
            onChange={(e) => setItc(e.target.value as ItcChoice)}
          >
            {ITC_CHOICES.map((c) => (
              <option key={c} value={c}>
                {ITC_LABEL[c]}
              </option>
            ))}
          </select>
          {itc === "blocked" && (
            <p className="text-xs text-muted-foreground">
              Food, cars, club fees, personal use… reported and reversed in
              GSTR-3B 4(B)(1).
            </p>
          )}
        </div>
        <div className={field}>
          <Label htmlFor="b-itc-month">Claim the credit in</Label>
          <Input
            id="b-itc-month"
            type="month"
            value={itcMonth || fpToMonth(fpOf(billDate))}
            min={billDate.slice(0, 7)}
            onChange={(e) => setItcMonth(e.target.value)}
            disabled={itc === "not_claimed"}
          />
          <p className="text-xs text-muted-foreground">
            The bill&apos;s month, unless you claim it later.
          </p>
        </div>
        {isd && (
          <p className="self-end text-xs text-muted-foreground sm:col-span-2">
            Credit your Input Service Distributor passed on (ISD invoice,
            GSTR-6). Nothing is payable; it goes to GSTR-3B 4(A)(4).
          </p>
        )}
        {supplyType === "regular" && (
          <div className="flex items-start gap-3 pt-6">
            <Switch
              id="b-rcm"
              checked={reverseCharge}
              onCheckedChange={setReverseCharge}
            />
            <div>
              <Label htmlFor="b-rcm">Reverse charge</Label>
              <p className="text-xs text-muted-foreground">
                You pay the GST to the government, not the supplier (GTA, legal
                services…).
              </p>
            </div>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="border-b bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="w-8 px-3 py-2.5">#</th>
                <th className="px-2 py-2.5">Item</th>
                <th className="w-28 px-2 py-2.5">HSN/SAC</th>
                {isd ? (
                  <th colSpan={4} className="px-2 py-2.5">
                    Credit distributed (IGST, or CGST + SGST; cess)
                  </th>
                ) : (
                  <>
                    <th className="w-24 px-2 py-2.5">Qty</th>
                    <th className="w-32 px-2 py-2.5">Price</th>
                    <th className="w-20 px-2 py-2.5">Disc %</th>
                    <th className="w-28 px-2 py-2.5">GST</th>
                  </>
                )}
                <th className="w-32 px-2 py-2.5 text-right">
                  {isd ? "Credit" : "Amount"}
                </th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {lines.map((l, i) => {
                const a = computed.lines[i];
                return (
                  <tr key={l.key} className="align-top">
                    <td className="px-3 py-3 text-muted-foreground">{i + 1}</td>
                    <td className="px-2 py-2">
                      <Input
                        value={l.name}
                        onChange={(e) =>
                          update(l.key, { name: e.target.value })
                        }
                        placeholder="What you bought"
                        aria-label={`Item ${i + 1}`}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <Input
                        value={l.hsn}
                        onChange={(e) => update(l.key, { hsn: e.target.value })}
                        aria-label={`HSN ${i + 1}`}
                      />
                    </td>
                    {isd ? (
                      <td colSpan={4} className="px-2 py-2">
                        <div className="grid grid-cols-4 gap-2">
                          {(["igst", "cgst", "sgst", "cess"] as const).map(
                            (h) => (
                              <label
                                key={h}
                                className="text-xs text-muted-foreground"
                              >
                                {h.toUpperCase()}
                                <Input
                                  value={l[h]}
                                  inputMode="decimal"
                                  placeholder="0.00"
                                  className="mt-1"
                                  onChange={(e) =>
                                    update(l.key, { [h]: e.target.value })
                                  }
                                  aria-label={`${h.toUpperCase()} ${i + 1}`}
                                />
                              </label>
                            ),
                          )}
                        </div>
                      </td>
                    ) : (
                      <>
                        <td className="px-2 py-2">
                          <Input
                            value={l.quantity}
                            inputMode="decimal"
                            onChange={(e) =>
                              update(l.key, { quantity: e.target.value })
                            }
                            aria-label={`Quantity ${i + 1}`}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <Input
                            value={l.unitPrice}
                            inputMode="decimal"
                            onChange={(e) =>
                              update(l.key, { unitPrice: e.target.value })
                            }
                            placeholder="0.00"
                            aria-label={`Price ${i + 1}`}
                          />
                          <label className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                            <input
                              type="checkbox"
                              checked={l.priceIncludesTax}
                              onChange={(e) =>
                                update(l.key, {
                                  priceIncludesTax: e.target.checked,
                                })
                              }
                            />
                            Incl. GST
                          </label>
                        </td>
                        <td className="px-2 py-2">
                          <Input
                            value={l.discountPercent}
                            inputMode="decimal"
                            onChange={(e) =>
                              update(l.key, { discountPercent: e.target.value })
                            }
                            aria-label={`Discount ${i + 1}`}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <SearchableSelect
                            value={l.taxRate}
                            onValueChange={(taxRate) =>
                              update(
                                l.key,
                                Number(taxRate) > 0
                                  ? { taxRate, gstTreatment: "" }
                                  : { taxRate },
                              )
                            }
                            options={TAX_RATE_OPTIONS}
                            searchPlaceholder="Rate…"
                            aria-label={`GST rate ${i + 1}`}
                          />
                          {Number(l.taxRate) === 0 && (
                            <select
                              className="mt-1 h-7 w-full rounded-md border bg-background px-1 text-xs"
                              value={l.gstTreatment}
                              onChange={(e) => {
                                const gstTreatment = e.target
                                  .value as EditorLine["gstTreatment"];
                                update(
                                  l.key,
                                  gstTreatment
                                    ? { gstTreatment, cessRate: "0" }
                                    : { gstTreatment },
                                );
                              }}
                              aria-label={`GST treatment ${i + 1}`}
                              title="For GSTR-3B table 5"
                            >
                              <option value="">Nil-rated</option>
                              <option value="exempt">Exempt</option>
                              <option value="non_gst">Non-GST</option>
                            </select>
                          )}
                          {/* Exempt and non-GST lines carry no cess either. */}
                          {!(Number(l.taxRate) === 0 && l.gstTreatment) && (
                            <label className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                              Cess %
                              <Input
                                value={l.cessRate}
                                inputMode="decimal"
                                className="h-7 w-16 px-2 text-xs"
                                onChange={(e) =>
                                  update(l.key, { cessRate: e.target.value })
                                }
                                aria-label={`Cess rate ${i + 1}`}
                              />
                            </label>
                          )}
                        </td>
                      </>
                    )}
                    <td className="px-2 py-3 text-right tabular-nums">
                      {isd
                        ? formatCurrency(
                            String(
                              Number(a?.igst ?? 0) +
                                Number(a?.cgst ?? 0) +
                                Number(a?.sgst ?? 0) +
                                Number(a?.cess ?? 0),
                            ),
                          )
                        : formatCurrency(a?.total ?? "0")}
                      {!isd && (
                        <div className="text-xs text-muted-foreground">
                          Taxable {formatCurrency(a?.taxableValue ?? "0")}
                        </div>
                      )}
                    </td>
                    <td className="px-1 py-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove item ${i + 1}`}
                        disabled={lines.length === 1}
                        onClick={() =>
                          setLines((cur) => cur.filter((x) => x.key !== l.key))
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4 border-t p-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setLines((cur) => [...cur, blankLine(cur.at(-1)?.taxRate)])
            }
            disabled={lines.length >= 200}
          >
            <Plus className="mr-1 h-4 w-4" /> Add item
          </Button>
          <dl className="grid min-w-[260px] grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Taxable value</dt>
            <dd className="text-right tabular-nums">
              {formatCurrency(t.taxableTotal)}
            </dd>
            {interstate ? (
              <>
                <dt className="text-muted-foreground">IGST</dt>
                <dd className="text-right tabular-nums">
                  {formatCurrency(t.igstTotal)}
                </dd>
              </>
            ) : (
              <>
                <dt className="text-muted-foreground">CGST</dt>
                <dd className="text-right tabular-nums">
                  {formatCurrency(t.cgstTotal)}
                </dd>
                <dt className="text-muted-foreground">SGST</dt>
                <dd className="text-right tabular-nums">
                  {formatCurrency(t.sgstTotal)}
                </dd>
              </>
            )}
            {Number(t.cessTotal) !== 0 && (
              <>
                <dt className="text-muted-foreground">Cess</dt>
                <dd className="text-right tabular-nums">
                  {formatCurrency(t.cessTotal)}
                </dd>
              </>
            )}
            {!isd && (
              <>
                <dt className="flex items-center gap-2 text-muted-foreground">
                  <input
                    id="b-round"
                    type="checkbox"
                    checked={roundOff}
                    onChange={(e) => setRoundOff(e.target.checked)}
                  />
                  <label htmlFor="b-round">Round off</label>
                </dt>
                <dd className="text-right tabular-nums">
                  {formatCurrency(t.roundOff)}
                </dd>
              </>
            )}
            <dt className="border-t pt-1 font-semibold">
              {reverseCharge && supplyType === "regular"
                ? "Payable to supplier"
                : "Total"}
            </dt>
            <dd className="border-t pt-1 text-right font-semibold tabular-nums">
              {formatCurrency(t.total)}
            </dd>
            {itc !== "not_claimed" && taxTotal > 0 && (
              <>
                <dt className="text-xs text-emerald-700 dark:text-emerald-400">
                  {itc === "blocked"
                    ? "Tax (blocked, no credit)"
                    : "Input tax credit"}
                </dt>
                <dd className="text-right text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(String(taxTotal))}
                </dd>
              </>
            )}
          </dl>
        </div>
        {reverseCharge && supplyType === "regular" && (
          <p className="border-t bg-amber-500/5 px-4 py-2 text-xs text-amber-800 dark:text-amber-300">
            Reverse charge: pay {formatCurrency(String(taxTotal))} of GST
            yourself in cash with GSTR-3B (3.1(d)); it then comes back as
            credit.
          </p>
        )}
      </section>

      <section className={cn(field, "rounded-xl border bg-card p-4")}>
        <Label htmlFor="b-notes">Notes</Label>
        <Textarea
          id="b-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          placeholder="Anything to remember about this bill"
        />
      </section>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" asChild>
          <Link
            href={
              existing
                ? `/billing/purchases/${existing.id}`
                : "/billing/purchases"
            }
          >
            Cancel
          </Link>
        </Button>
        {(!existing || existing.status === "draft") && (
          <Button
            variant="outline"
            onClick={() => save("draft")}
            disabled={!!saving}
          >
            {saving === "draft" && (
              <LoadingSpinner size="sm" className="mr-2" />
            )}
            Save as draft
          </Button>
        )}
        <Button onClick={() => save("active")} disabled={!!saving}>
          {saving === "active" && <LoadingSpinner size="sm" className="mr-2" />}
          {existing && existing.status !== "draft"
            ? "Save changes"
            : `Save ${PURCHASE_KIND_LABEL[kind].toLowerCase()}`}
        </Button>
      </div>
      <p className="text-right text-xs text-muted-foreground">
        Supplier in {vendor.stateCode ? gstStateLabel(vendor.stateCode) : "—"} ·
        Place of supply {placeOfSupply ? gstStateLabel(placeOfSupply) : "—"}
      </p>
    </div>
  );
}
