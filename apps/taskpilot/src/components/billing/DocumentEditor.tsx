"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { toast } from "sonner";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCustomers } from "@/lib/hooks/useCustomers";
import { formatCurrency } from "@/lib/format-currency";
import { formatPaise, keptRoundOff, parseScaled, toPaise } from "@/lib/billing/calc";
import { valuesById } from "@/lib/billing/custom-fields";
import { FOREIGN_COUNTRY, stateCodeFromGstin } from "@/lib/billing/gst-states";
import { creditRoom, issuedNotesExcept } from "@/lib/billing/notes";
import {
  SERIES_DOC_TYPES,
  formatDocumentNumber,
  prefixForRegistration,
  suffixFor,
  type SeriesDocType,
} from "@/lib/billing/settings";
import { chargesNoTax, computeForSupply, isExport, supplyTypeProblem, type SupplyType } from "@/lib/billing/supply";
import {
  DOC_TYPE_BASE,
  DOC_TYPE_LABEL,
  addDays,
  isNote,
  todayIst,
  type BillingDocType,
  type BillingDocument,
  type ShipToDetails,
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
import {
  blankLine,
  calcSafe,
  lineFieldDefaults,
  lineFromDocument,
  lineFromItem,
  linesInput,
  type EditorLine,
} from "./editor-lines";
import { CustomFieldInputs, activeFields, documentFieldDefaults } from "./editor/CustomFieldInputs";
import { EditorLinesTable } from "./editor/EditorLinesTable";
import { GstQuestion } from "./editor/GstQuestion";
import { IssueWarnings, OrderNotice } from "./editor/EditorNotices";
import { NoteHeader } from "./editor/NoteHeader";
import { BuyerSummary, CustomerSummary } from "./editor/PartySummary";
import { PlaceOfSupplyField } from "./editor/PlaceOfSupplyField";
import { ShipToFields } from "./editor/ShipToFields";
import { SupplyFields } from "./editor/SupplyFields";
import { useBillingSettings, useSaveDocument, type BillingItemOption } from "./hooks";

const fieldClass =
  "h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

const isSeriesType = (t: BillingDocType): t is SeriesDocType => (SERIES_DOC_TYPES as readonly string[]).includes(t);

export function DocumentEditor({
  type,
  existing,
  against,
}: {
  type: BillingDocType;
  existing?: BillingDocument;
  /** On a credit or debit note: the issued invoice it adjusts. */
  against?: BillingDocument;
}) {
  const router = useRouter();
  const label = DOC_TYPE_LABEL[type];
  const base = DOC_TYPE_BASE[type];
  const note = isNote(type) ? (against ?? null) : null;

  const settingsQuery = useBillingSettings();
  const customersQuery = useCustomers({ isActive: true });
  const save = useSaveDocument(type, existing?.id);

  const data = settingsQuery.data;
  const settings = data?.settings;
  const isDraftDoc = existing?.status === "draft";
  const issuedDoc = !!existing && !isDraftDoc;
  // Renumbering an issued document is for owners and admins only.
  const numberLocked = issuedDoc && !data?.canManage;
  const fyYear = issuedDoc && existing.fy ? parseInt(existing.fy.slice(0, 4), 10) : null;
  const fyMin = fyYear ? `${fyYear}-04-01` : undefined;
  const fyMax = fyYear ? `${fyYear + 1}-03-31` : undefined;

  const [registrationId, setRegistrationId] = useState(existing?.gstRegistrationId ?? note?.gstRegistrationId ?? "");
  const registration = data?.registrations.find((r) => (r.id ?? "") === registrationId) ?? null;
  const currentState = registrationId ? (registration?.stateCode ?? null) : (data?.seller.stateCode ?? null);
  // An issued document keeps the seller it was issued under, as the server
  // does; a note follows its invoice; a draft or a new one uses today's.
  const keptSeller = issuedDoc ? existing.seller : note?.seller;
  const sellerState = keptSeller ? keptSeller.stateCode || stateCodeFromGstin(keptSeller.gstin) || currentState : currentState;
  const registered = keptSeller ? !!keptSeller.gstin : data?.gstStatus === "registered" && !!(registrationId ? registration?.gstin : data?.seller.gstin);

  const [customerId, setCustomerId] = useState(existing?.customerId ?? "");
  const [issueDate, setIssueDate] = useState(existing?.issueDate ?? todayIst());
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? "");
  const [placeOfSupply, setPlaceOfSupply] = useState(existing?.placeOfSupply ?? note?.placeOfSupply ?? "");
  const [reference, setReference] = useState(existing?.reference ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [terms, setTerms] = useState(existing?.terms ?? "");
  const [supplyChoice, setSupplyChoice] = useState<SupplyType>(existing?.supplyType ?? note?.supplyType ?? "tax_invoice");
  const [lutReference, setLutReference] = useState(existing?.lutReference ?? "");
  const [prefixId, setPrefixId] = useState(existing?.prefixId ?? "");
  const [suffixId, setSuffixId] = useState(existing?.suffixId ?? "");
  const [shipTo, setShipTo] = useState<ShipToDetails | null>(existing?.shipTo ?? null);
  const [docFields, setDocFields] = useState<Record<string, string>>(() =>
    existing ? valuesById(existing.customFields) : {}
  );
  const [noteReason, setNoteReason] = useState(existing?.noteReason ?? "");
  const [lines, setLines] = useState<EditorLine[]>(() =>
    existing ? existing.lines.map(lineFromDocument) : note ? note.lines.map(lineFromDocument) : [blankLine()]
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

  const docDefs = activeFields(settings?.customFields, "document");
  const lineDefs = activeFields(settings?.customFields, "line");

  // Defaults from settings arrive after the first render; apply them once, and
  // only to a new document.
  const [defaultsApplied, setDefaultsApplied] = useState(!!existing);
  if (!defaultsApplied && settings) {
    setDefaultsApplied(true);
    if (!note) {
      const days = type === "invoice" ? settings.defaultDueDays : settings.quotationValidDays;
      setDueDate(addDays(issueDate, days));
      setPlaceOfSupply((p) => p || sellerState || "");
    }
    setNotes((n) => n || settings.notes);
    setTerms((t) => t || settings.terms);
    setDocFields((f) => ({ ...documentFieldDefaults(settings.customFields), ...f }));
    const lineDefaults = lineFieldDefaults(settings.customFields);
    setLines((ls) => ls.map((l) => ({ ...l, customFields: { ...lineDefaults, ...l.customFields } })));
  }

  // Fixed once issued and on a note; without a GSTIN, always a bill of supply.
  const supplyType: SupplyType = issuedDoc
    ? existing.supplyType
    : note
      ? note.supplyType
      : data?.gstStatus === "unregistered"
        ? "bill_of_supply"
        : supplyChoice;
  const taxed = !chargesNoTax(supplyType);

  const chooseSupply = (next: SupplyType) => {
    setSupplyChoice(next);
    // An export goes to a place of supply outside India.
    if (isExport(next)) setPlaceOfSupply(FOREIGN_COUNTRY);
    else if (placeOfSupply === FOREIGN_COUNTRY) setPlaceOfSupply(sellerState ?? "");
  };

  const defaultDays = settings && !note ? (type === "invoice" ? settings.defaultDueDays : settings.quotationValidDays) : null;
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
  // A draft opened from a shop order has the buyer's name and address, and no customer record yet.
  const buyerOnly = !!existing && !existing.customerId && !customerId && !!existing.customer.name;

  const chooseCustomer = (c: { id: string; gstin?: string | null }) => {
    setCustomerId(c.id);
    // Place of supply follows the buyer's GSTIN; without one it is left as is.
    // An issued document keeps its own, as the server does.
    const state = stateCodeFromGstin(c.gstin);
    if (state && !issuedDoc && !isExport(supplyType)) setPlaceOfSupply(state);
  };

  // An issued document and a note keep the tax split they were issued with.
  const interstate = issuedDoc
    ? existing.isInterstate
    : note
      ? note.isInterstate
      : !!sellerState && !!placeOfSupply && sellerState !== placeOfSupply;
  const taxInterstate = interstate || isExport(supplyType);
  // An issued document keeps the round-off it was issued with, as the server does.
  const roundOff = issuedDoc
    ? keptRoundOff(existing, settings?.roundOff ?? true)
    : note
      ? keptRoundOff(note, settings?.roundOff ?? true)
      : (settings?.roundOff ?? true);
  const { computed, extraAmount } = useMemo(() => {
    const opts = { supplyType, interstate, roundOff, charges: chargesForCalc(charges) };
    // A percentage is of the taxable total before the discount (it comes off
    // before tax), so work that out first.
    const before = computeForSupply(lines.map(calcSafe), opts).totals;
    const amount = extraDiscountAmount(extra, before.taxableTotal);
    return { computed: computeForSupply(lines.map(calcSafe), { ...opts, extraDiscount: amount }), extraAmount: amount };
  }, [lines, charges, extra, interstate, roundOff, supplyType]);

  // --- Numbering --------------------------------------------------------------
  const numberingRegistration = note ? (note.gstRegistrationId ?? null) : registrationId || null;
  const prefixChoices =
    settings && isSeriesType(type)
      ? settings.prefixes[type].filter((p) => (p.registrationId ?? null) === numberingRegistration)
      : [];
  const suffixChoices = settings && isSeriesType(type) ? settings.suffixes[type] : [];
  const nextNumber = (() => {
    if (!data || !settings) return undefined;
    if (!isSeriesType(type)) return data.nextNumbers[type];
    const prefix = prefixForRegistration(settings, type, numberingRegistration, prefixId || null);
    const summary = data.series.find((s) => s.docType === type && s.prefixId === prefix?.id);
    if (!prefix) return undefined;
    const suffix = suffixFor(settings, type, suffixId || null)?.value ?? "";
    return `${formatDocumentNumber(prefix.value, data.fy, summary?.sequence ?? 1)}${suffix}`;
  })();
  const prefixLabel = nextNumber?.split("/")[0];

  // --- Notes ------------------------------------------------------------------
  const roomPaise = note ? creditRoom(note.total, issuedNotesExcept(note.adjustments, existing?.id)) : 0;

  const update = (key: string, patch: Partial<EditorLine>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const validDiscount = (v: string) => parseScaled(v, 2) !== null && Number(v) <= 100;

  const addItem = (item: BillingItemOption, quantity: string) => {
    const line = lineFromItem(item, quantity, lineFieldDefaults(settings?.customFields));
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
      customerId: note ? note.customerId : customerId,
      supplyType,
      gstRegistrationId: note ? note.gstRegistrationId : registrationId || null,
      prefixId: prefixId || null,
      suffixId: suffixId || null,
      lutReference: supplyType === "export_lut" ? lutReference : null,
      shipTo: shipTo && shipTo.name.trim() ? { ...shipTo, stateCode: shipTo.stateCode || null } : null,
      customFields: docFields,
      adjustsDocumentId: note?.id ?? null,
      noteReason: note ? noteReason : null,
      issueDate,
      dueDate: note ? null : dueDate || null,
      placeOfSupply: note ? (note.placeOfSupply ?? "") : placeOfSupply,
      reference,
      notes,
      terms,
      lines: linesInput(lines, taxed),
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
    if (note && type === "credit_note" && !asDraft && toPaise(computed.totals.total) > roomPaise) {
      setError(
        `This credit note is ${formatCurrency(computed.totals.total)}, more than the ${formatCurrency(formatPaise(Math.max(roomPaise, 0)))} left on ${note.number}.`
      );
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
  if (data && !data.canEdit) {
    return <p className="text-sm text-muted-foreground">Viewers cannot create or edit documents.</p>;
  }

  const t = computed.totals;
  const supplyProblem =
    !issuedDoc && !note && data && data.gstStatus !== "unknown"
      ? supplyTypeProblem(supplyType, {
          sellerRegistered: registered,
          placeOfSupply: placeOfSupply || null,
          reverseChargeAllowed: data.reverseChargeAllowed,
        })
      : null;
  const eInvoiceBlocked = !issuedDoc && type !== "quotation" && registered && registration?.eInvoiceApplicable;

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
              : `Create ${label.toLowerCase()}`}
        </h2>
        {prefixLabel && !issuedDoc && (
          <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            Numbered {prefixLabel}/… on issue
          </span>
        )}
      </div>

      {data?.gstStatus === "unknown" && !issuedDoc && !note && <GstQuestion canAnswer={data.canManage} />}

      {existing?.sourceOrder && <OrderNotice order={existing.sourceOrder} total={t.total} />}
      <IssueWarnings
        label={label}
        missingSellerState={!sellerState && !issuedDoc && !note && taxed && !isExport(supplyType) && data?.gstStatus !== "unknown"}
        eInvoiceRegistration={eInvoiceBlocked && registration ? registration : null}
        supplyProblem={supplyProblem}
      />

      <div className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-2">
        <div className="space-y-3">
          {note ? (
            <NoteHeader
              invoice={note}
              credit={type === "credit_note"}
              roomPaise={roomPaise}
              reason={noteReason}
              onReason={setNoteReason}
            />
          ) : (
            <>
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
              {buyerOnly && <BuyerSummary buyer={existing.customer} />}
              {customer && <CustomerSummary customer={customer} />}
              {type !== "quotation" && (
                <ShipToFields
                  value={shipTo}
                  onChange={setShipTo}
                  fallbackName={customer?.companyName || customer?.customerName || existing?.customer.name || ""}
                />
              )}
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <NumberField
              label={label}
              value={customNumber}
              onChange={setCustomNumber}
              next={isDraftDoc || !existing ? nextNumber : undefined}
              issued={issuedDoc}
              locked={numberLocked}
            />
          </div>
          <label className="block text-sm font-medium">
            {label} date
            <Input
              type="date"
              className="mt-1"
              value={issueDate}
              min={fyMin}
              max={fyMax}
              onChange={(e) => changeIssueDate(e.target.value)}
            />
            {issuedDoc && (
              <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                Must be within FY {existing.fy}
              </span>
            )}
          </label>
          {!note && (
            <label className="block text-sm font-medium">
              {type === "invoice" ? "Due date" : "Valid till"}
              <Input
                type="date"
                className="mt-1"
                value={dueDate}
                min={issueDate || undefined}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </label>
          )}
          {type !== "quotation" && (
            <div className="col-span-2">
              <SupplyFields
                supplyType={supplyType}
                onSupplyType={chooseSupply}
                registered={registered}
                reverseChargeAllowed={data?.reverseChargeAllowed ?? false}
                supplyLocked={issuedDoc || !!note}
                lutReference={lutReference}
                onLutReference={setLutReference}
                registrations={data?.registrations ?? []}
                registrationId={registrationId}
                onRegistration={(id) => {
                  setRegistrationId(id);
                  setPrefixId("");
                }}
                registrationLocked={issuedDoc || !!note}
                prefixes={prefixChoices}
                prefixId={prefixId}
                onPrefix={setPrefixId}
                suffixes={suffixChoices}
                suffixId={suffixId}
                onSuffix={setSuffixId}
                numberingLocked={issuedDoc}
              />
            </div>
          )}
          <PlaceOfSupplyField
            value={placeOfSupply}
            onChange={setPlaceOfSupply}
            issued={issuedDoc}
            note={!!note}
            label={label}
            supplyType={supplyType}
            interstate={interstate}
          />
          <label className="col-span-2 block text-sm font-medium">
            Reference <span className="font-normal text-muted-foreground">(PO number, optional)</span>
            <Input className="mt-1" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} />
          </label>
        </div>
      </div>

      {docDefs.length > 0 && (
        <div className="rounded-xl border bg-card p-4">
          <h3 className="text-sm font-semibold">Additional details</h3>
          <CustomFieldInputs className="mt-3 md:grid-cols-3" defs={docDefs} keepValues={issuedDoc} values={docFields} onChange={setDocFields} />
        </div>
      )}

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
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLines((ls) => [...ls, blankLine(lineFieldDefaults(settings?.customFields))])}
              >
                <Plus className="mr-1.5 h-4 w-4" /> Blank line
              </Button>
            </div>
          </div>
          <ProductPicker onAdd={addItem} />
        </div>

        <EditorLinesTable
          lines={lines}
          amounts={computed.lines}
          taxed={taxed}
          lineFields={lineDefs}
          issued={issuedDoc}
          onUpdate={update}
          onRemove={(key) => setLines((ls) => ls.filter((x) => x.key !== key))}
        />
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
            Terms
            <Textarea className="mt-1" rows={3} value={terms} onChange={(e) => setTerms(e.target.value)} maxLength={2000} />
          </label>
        </div>

        <TotalsCard
          totals={t}
          charges={charges}
          chargeAmounts={computed.charges}
          interstate={taxInterstate}
          extra={extra}
          onExtraChange={setExtra}
          supplyType={supplyType}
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
