"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useCustomers } from "@/lib/hooks/useCustomers";
import { formatCurrency } from "@/lib/format-currency";
import { TAX_RATE_VALUES } from "@/lib/tax-rates";
import { computeDocument, formatPaise, keptRoundOff, parseScaled, toPaise } from "@/lib/billing/calc";
import { GST_STATES, gstStateLabel, stateCodeFromGstin } from "@/lib/billing/gst-states";
import {
  DOC_TYPE_LABEL,
  addDays,
  todayIst,
  type BillingDocType,
  type BillingDocument,
} from "@/lib/billing/types";
import { billingDocumentInputSchema } from "@/lib/billing/validation";
import { CustomerPicker } from "./CustomerPicker";
import {
  ChargesEditor,
  NumberField,
  TransportFields,
  chargesError,
  chargesForCalc,
  chargesFrom,
  cleanAmount,
  extraDiscountAmount,
  extraDiscountError,
  transportFrom,
  transportInput,
  type ExtraDiscountState,
} from "./DocumentExtras";
import { EditorActionBar, TotalsCard, type EditorSaveMode } from "./TotalsCard";
import { InlinePayment, inlinePaymentDefaults, inlinePaymentInput } from "./InlinePayment";
import { ProductPicker } from "./ProductPicker";
import { blankLine, calcSafe, lineFromItem, newKey, trimNumber, type EditorLine } from "./editor-lines";
import { useBillingSettings, useSaveDocument, type BillingItemOption } from "./hooks";

const fieldClass =
  "h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

export function DocumentEditor({
  type,
  existing,
}: {
  type: BillingDocType;
  existing?: BillingDocument;
}) {
  const router = useRouter();
  const label = DOC_TYPE_LABEL[type];
  const base = type === "invoice" ? "/billing/invoices" : "/billing/quotations";

  const settingsQuery = useBillingSettings();
  const customersQuery = useCustomers({ isActive: true });
  const save = useSaveDocument(type, existing?.id);

  const settings = settingsQuery.data?.settings;
  const isDraftDoc = existing?.status === "draft";
  const issuedDoc = !!existing && !isDraftDoc;
  const currentState = settingsQuery.data?.seller.stateCode ?? null;
  // An issued document keeps the seller it was issued under, as the server
  // does; a draft or a new one uses today's.
  const sellerState = issuedDoc
    ? existing.seller.stateCode || stateCodeFromGstin(existing.seller.gstin) || currentState
    : currentState;
  // Renumbering an issued document is for owners and admins only.
  const numberLocked = issuedDoc && !settingsQuery.data?.canManage;

  const [customerId, setCustomerId] = useState(existing?.customerId ?? "");
  const [issueDate, setIssueDate] = useState(existing?.issueDate ?? todayIst());
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? "");
  const [placeOfSupply, setPlaceOfSupply] = useState(existing?.placeOfSupply ?? "");
  const [reference, setReference] = useState(existing?.reference ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [terms, setTerms] = useState(existing?.terms ?? "");
  const [lines, setLines] = useState<EditorLine[]>(() =>
    existing
      ? existing.lines.map((l) => ({
          key: newKey(),
          itemId: l.itemId,
          name: l.name,
          description: l.description ?? "",
          hsn: l.hsn ?? "",
          unit: l.unit ?? "",
          quantity: trimNumber(l.quantity),
          unitPrice: l.unitPrice,
          priceIncludesTax: l.priceIncludesTax,
          discountPercent: trimNumber(l.discountPercent),
          taxRate: l.taxRate,
        }))
      : [blankLine()]
  );
  const [discountAll, setDiscountAll] = useState("");
  const [customNumber, setCustomNumber] = useState(existing && !isDraftDoc ? existing.number : "");
  const [charges, setCharges] = useState(() => chargesFrom(existing));
  const [extra, setExtra] = useState<ExtraDiscountState>(() => ({
    mode: "amount",
    value: existing && Number(existing.extraDiscount) > 0 ? existing.extraDiscount : "",
  }));
  const [transport, setTransport] = useState(() => transportFrom(existing));
  const [transportOpen, setTransportOpen] = useState(() => !!existing?.transport);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<EditorSaveMode | null>(null);
  const submitting = useRef(false);

  // Money received as the invoice is raised. New invoices only; later
  // payments are recorded against the issued invoice.
  const takesPayment = type === "invoice" && !existing;
  const [pay, setPay] = useState(inlinePaymentDefaults);

  // Defaults from settings arrive after the first render; apply them once, and
  // only to a new document.
  const [defaultsApplied, setDefaultsApplied] = useState(!!existing);
  if (!defaultsApplied && settings) {
    setDefaultsApplied(true);
    const days = type === "invoice" ? settings.defaultDueDays : settings.quotationValidDays;
    setDueDate(addDays(issueDate, days));
    setNotes((n) => n || settings.notes);
    setTerms((t) => t || settings.terms);
    setPlaceOfSupply((p) => p || sellerState || "");
  }

  const defaultDays = settings
    ? type === "invoice"
      ? settings.defaultDueDays
      : settings.quotationValidDays
    : null;
  const changeIssueDate = (next: string) => {
    if (
      defaultDays !== null &&
      /^\d{4}-\d{2}-\d{2}$/.test(next) &&
      (!dueDate || dueDate === addDays(issueDate, defaultDays))
    ) {
      setDueDate(addDays(next, defaultDays));
    }
    setIssueDate(next);
  };

  const customers = customersQuery.data ?? [];
  const customer = customers.find((c) => c.id === customerId);

  const chooseCustomer = (c: { id: string; gstin?: string | null }) => {
    setCustomerId(c.id);
    // Place of supply follows the buyer's GSTIN; without one it is left as is.
    // An issued document keeps its own, as the server does.
    const state = stateCodeFromGstin(c.gstin);
    if (state && !issuedDoc) setPlaceOfSupply(state);
  };

  // An issued document keeps the tax split it was issued with.
  const interstate = issuedDoc
    ? existing.isInterstate
    : !!sellerState && !!placeOfSupply && sellerState !== placeOfSupply;
  // An issued document keeps the round-off it was issued with, as the server does.
  const roundOff = issuedDoc
    ? keptRoundOff(existing, settings?.roundOff ?? true)
    : (settings?.roundOff ?? true);
  const { computed, extraAmount } = useMemo(() => {
    const opts = { interstate, roundOff, charges: chargesForCalc(charges) };
    // A percentage is of the taxable total before the discount (it comes off
    // before tax), so work that out first.
    const before = computeDocument(lines.map(calcSafe), opts).totals;
    const amount = extraDiscountAmount(extra, before.taxableTotal);
    return { computed: computeDocument(lines.map(calcSafe), { ...opts, extraDiscount: amount }), extraAmount: amount };
  }, [lines, charges, extra, interstate, roundOff]);

  const update = (key: string, patch: Partial<EditorLine>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const validDiscount = (v: string) => parseScaled(v, 2) !== null && Number(v) <= 100;

  const addItem = (item: BillingItemOption, quantity: string) => {
    const line = lineFromItem(item, quantity);
    if (discountAll.trim() && validDiscount(discountAll.trim())) line.discountPercent = discountAll.trim();
    setLines((ls) => {
      // Replace a blank first line rather than leaving it behind.
      const blanks = ls.length === 1 && !ls[0].name && !ls[0].unitPrice;
      return blanks ? [line] : [...ls, line];
    });
  };

  const applyDiscountAll = (v: string) => {
    setDiscountAll(v);
    const pct = v.trim() || "0";
    if (validDiscount(pct)) setLines((ls) => ls.map((l) => ({ ...l, discountPercent: pct })));
  };

  const itemCount = lines.filter((l) => l.name.trim()).length;
  const qtyTotal = lines.reduce((acc, l) => acc + (Number(calcSafe(l).quantity) || 0), 0);

  const submit = async (mode: EditorSaveMode) => {
    // Two clicks in one tick both get here before `saving` re-renders.
    if (submitting.current) return;
    setError(null);
    // Caught here rather than by the schema, which would save a bad discount as
    // none and name no field for a bad charge.
    const extraError = extraDiscountError(extra);
    if (extraError) {
      setError(`Extra discount: ${extraError}.`);
      return;
    }
    const chargeError = chargesError(charges);
    if (chargeError) {
      setError(`${chargeError}.`);
      return;
    }
    const asDraft = mode === "draft";
    const payment = takesPayment && !asDraft ? inlinePaymentInput(pay, computed.totals.total) : null;
    const input = {
      customerId,
      issueDate,
      dueDate: dueDate || null,
      placeOfSupply,
      reference,
      notes,
      terms,
      lines: lines.map((l) => ({
        itemId: l.itemId,
        name: l.name,
        description: l.description,
        hsn: l.hsn,
        unit: l.unit,
        quantity: l.quantity.trim(),
        unitPrice: l.unitPrice.trim() || "0",
        priceIncludesTax: l.priceIncludesTax,
        discountPercent: l.discountPercent.trim() || "0",
        taxRate: l.taxRate,
      })),
      charges: charges.map((c) => ({ name: c.name, amount: cleanAmount(c.amount), taxRate: c.taxRate })),
      extraDiscount: extraAmount,
      transport: transportInput(transport),
      // A draft keeps no number; one typed for it is used when it is issued.
      // An issued document sends one only when it changes, so a number saved
      // before today's rules still saves unchanged.
      customNumber: asDraft || (issuedDoc && customNumber.trim() === existing.number) ? null : customNumber.trim() || null,
      draft: asDraft,
      payment,
    };
    const parsed = billingDocumentInputSchema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const at = typeof issue.path[1] === "number" ? issue.path[1] + 1 : null;
      const chargeName = issue.path[0] === "charges" && at ? charges[at - 1]?.name.trim() || `Charge ${at}` : null;
      const where = issue.path[0] === "lines" && at ? `Line ${at}: ` : chargeName ? `${chargeName}: ` : "";
      setError(`${where}${issue.message}`);
      return;
    }
    if (computed.tooLarge) {
      setError("That total is too large. Check the quantities and prices.");
      return;
    }
    if (computed.discountTooLarge) {
      setError("The extra discount is more than the taxable value of the bill.");
      return;
    }
    if (payment && toPaise(payment.amount) > toPaise(computed.totals.total)) {
      setError(`The payment cannot be more than the total, ${formatCurrency(computed.totals.total)}.`);
      return;
    }
    setSaving(mode);
    submitting.current = true;
    try {
      const res = await save.mutateAsync(parsed.data);
      toast.success(
        asDraft
          ? "Draft saved"
          : isDraftDoc
            ? `${label} issued`
            : existing
              ? `${label} updated`
              : `${label} created`
      );
      // `saving` stays set: the buttons stay disabled until the page changes,
      // so a second click cannot save the document again.
      router.push(mode === "print" ? `${base}/${res.id}?print=1` : `${base}/${res.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
      setSaving(null);
      submitting.current = false;
    }
  };

  if (settingsQuery.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoadingSpinner size="sm" /> Loading…
      </div>
    );
  }
  if (settingsQuery.data && !settingsQuery.data.canEdit) {
    return <p className="text-sm text-muted-foreground">Viewers cannot create or edit documents.</p>;
  }

  const t = computed.totals;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="icon" aria-label="Back" onClick={() => router.back()}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h2 className="text-lg font-semibold">
          {isDraftDoc
            ? `Edit draft ${label.toLowerCase()}`
            : existing
              ? `Edit ${existing.number}`
              : `Create ${label}`}
        </h2>
        {settings && !existing && (
          <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            Numbered {type === "invoice" ? settings.invoicePrefix : settings.quotationPrefix}/… on save
          </span>
        )}
      </div>

      {!sellerState && !issuedDoc && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Your GST state is not set. You can save a draft, but it must be set before the {label.toLowerCase()}{" "}
          can be issued, so the right tax (CGST + SGST or IGST) is charged. Add your GSTIN in{" "}
          <Link href="/settings/organization" className="underline">
            the company profile
          </Link>{" "}
          or pick the state in{" "}
          <Link href="/billing/settings" className="underline">
            billing settings
          </Link>
          .
        </div>
      )}

      <div className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-2">
        <div className="space-y-3">
          <div className="text-sm font-medium">
            Customer
            <CustomerPicker
              customers={customers}
              loading={customersQuery.isLoading}
              value={customerId}
              fallbackName={existing && existing.customerId === customerId ? existing.customer.name : undefined}
              onChange={chooseCustomer}
            />
          </div>
          {customer && (
            <div className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
              <div className="font-medium text-foreground">{customer.companyName || customer.customerName}</div>
              {customer.companyAddress && <div className="whitespace-pre-line">{customer.companyAddress}</div>}
              <div>
                {[customer.phoneNumber, customer.email].filter(Boolean).join(" · ")}
              </div>
              <div>GSTIN: {customer.gstin || "Unregistered"}</div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <NumberField
              label={label}
              value={customNumber}
              onChange={setCustomNumber}
              next={isDraftDoc || !existing ? settingsQuery.data?.nextNumbers?.[type] : undefined}
              issued={issuedDoc}
              locked={numberLocked}
            />
          </div>
          <label className="block text-sm font-medium">
            {label} date
            <Input type="date" className="mt-1" value={issueDate} onChange={(e) => changeIssueDate(e.target.value)} />
          </label>
          <label className="block text-sm font-medium">
            {type === "invoice" ? "Due date" : "Valid till"}
            <Input type="date" className="mt-1" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
          <label className="col-span-2 block text-sm font-medium">
            Place of supply
            <select
              className={`${fieldClass} mt-1`}
              value={placeOfSupply}
              onChange={(e) => setPlaceOfSupply(e.target.value)}
              disabled={issuedDoc}
            >
              <option value="">Select a state</option>
              {GST_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {gstStateLabel(s.code)}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs font-normal text-muted-foreground">
              {issuedDoc
                ? `Kept as issued. To change it, cancel this ${label.toLowerCase()} and issue a new one.`
                : placeOfSupply
                ? interstate
                  ? "Interstate supply: IGST applies."
                  : "Within the state: CGST + SGST apply."
                : ""}
            </span>
          </label>
          <label className="col-span-2 block text-sm font-medium">
            Reference <span className="font-normal text-muted-foreground">(PO number, optional)</span>
            <Input className="mt-1" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} />
          </label>
        </div>
      </div>

      <div className="rounded-xl border bg-card">
        <div className="space-y-3 border-b px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Products & Services</h3>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                Discount % on all items
                <input
                  className={`${fieldClass} h-8 w-16`}
                  inputMode="decimal"
                  placeholder="0"
                  value={discountAll}
                  onChange={(e) => applyDiscountAll(e.target.value)}
                />
              </label>
              <Button variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, blankLine()])}>
                <Plus className="mr-1.5 h-4 w-4" /> Blank line
              </Button>
            </div>
          </div>
          <ProductPicker onAdd={addItem} />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[60rem] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr className="border-b">
                <th className="w-8 px-3 py-2">#</th>
                <th className="px-2 py-2">Item</th>
                <th className="w-24 px-2 py-2">HSN/SAC</th>
                <th className="w-20 px-2 py-2">Qty</th>
                <th className="w-20 px-2 py-2">Unit</th>
                <th className="w-32 px-2 py-2">Price</th>
                <th className="w-20 px-2 py-2">Disc %</th>
                <th className="w-24 px-2 py-2">GST</th>
                <th className="w-32 px-2 py-2 text-right">Amount</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.key} className="border-b align-top last:border-0">
                  <td className="px-3 py-2 pt-4 text-muted-foreground">{i + 1}</td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.name}
                      placeholder="Item name"
                      maxLength={200}
                      onChange={(e) => update(l.key, { name: e.target.value })}
                    />
                    <input
                      className={`${fieldClass} mt-1 h-8 text-xs`}
                      value={l.description}
                      placeholder="Description (optional)"
                      maxLength={1000}
                      onChange={(e) => update(l.key, { description: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.hsn}
                      inputMode="numeric"
                      maxLength={8}
                      onChange={(e) => update(l.key, { hsn: e.target.value.replace(/\D/g, "") })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.quantity}
                      inputMode="decimal"
                      onChange={(e) => update(l.key, { quantity: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.unit}
                      placeholder="Nos"
                      maxLength={20}
                      onChange={(e) => update(l.key, { unit: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.unitPrice}
                      inputMode="decimal"
                      placeholder="0.00"
                      onChange={(e) => update(l.key, { unitPrice: e.target.value })}
                    />
                    <label className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Checkbox
                        checked={l.priceIncludesTax}
                        onCheckedChange={(v) => update(l.key, { priceIncludesTax: v === true })}
                      />
                      Incl. tax
                    </label>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      className={fieldClass}
                      value={l.discountPercent}
                      inputMode="decimal"
                      onChange={(e) => update(l.key, { discountPercent: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select
                      className={fieldClass}
                      value={l.taxRate}
                      onChange={(e) => update(l.key, { taxRate: e.target.value })}
                    >
                      {TAX_RATE_VALUES.map((r) => (
                        <option key={r} value={r}>
                          {r}%
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-2 pt-4 text-right tabular-nums">
                    {formatCurrency(computed.lines[i]?.total ?? "0")}
                    <div className="text-xs text-muted-foreground">
                      Taxable {formatCurrency(computed.lines[i]?.taxableValue ?? "0")}
                    </div>
                  </td>
                  <td className="px-2 py-2 pt-3">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove line ${i + 1}`}
                      disabled={lines.length === 1}
                      onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap justify-between gap-2 border-t px-4 py-2 text-xs text-muted-foreground">
          <span>
            Items: <strong className="text-foreground">{itemCount}</strong>, Qty:{" "}
            <strong className="text-foreground tabular-nums">{Number(qtyTotal.toFixed(3))}</strong>
          </span>
          <span>
            Total <strong className="text-foreground tabular-nums">{formatCurrency(t.total)}</strong>
          </span>
        </div>
        <div className="border-t px-4 py-3">
          <ChargesEditor charges={charges} onChange={setCharges} computed={computed.charges} />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-[1fr_22rem]">
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <label className="block text-sm font-medium">
            Notes
            <Textarea className="mt-1" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
          </label>
          <label className="block text-sm font-medium">
            Terms & conditions
            <Textarea className="mt-1" rows={3} value={terms} onChange={(e) => setTerms(e.target.value)} maxLength={2000} />
          </label>
        </div>

        <TotalsCard
          totals={t}
          charges={charges}
          chargeAmounts={computed.charges}
          interstate={interstate}
          extra={extra}
          onExtraChange={setExtra}
        />
      </div>

      {type === "invoice" && (
        <TransportFields
          value={transport}
          onChange={setTransport}
          open={transportOpen}
          onOpenChange={setTransportOpen}
          total={t.total}
          hasGoods={lines.some((l) => l.name.trim() && !/^99/.test(l.hsn))}
        />
      )}

      {takesPayment && <InlinePayment value={pay} onChange={setPay} total={t.total} />}

      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <EditorActionBar
        total={t.total}
        label={label}
        isDraft={isDraftDoc}
        canDraft={!existing || isDraftDoc}
        pending={save.isPending || saving !== null}
        saving={saving}
        onCancel={() => router.back()}
        onSubmit={submit}
      />
    </div>
  );
}
