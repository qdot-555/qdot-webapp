"use client";

import { Plus, Trash2, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/format-currency";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TAX_RATE_OPTIONS } from "@/lib/tax-rates";
import { formatPaise, parseScaled, scaleToInrPaise, toPaise, type ChargeAmounts } from "@/lib/billing/calc";
import { TRANSPORT_MODES, transportDocLabel } from "@/lib/billing/challan";
import { currencyMeta, DEFAULT_CURRENCY } from "@/lib/billing/currencies";
import { MAX_DOCUMENT_NUMBER_LENGTH } from "@/lib/billing/settings";
import { EWAY_BILL_THRESHOLD, type BillingDocument } from "@/lib/billing/types";

const fieldClass =
  "h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

// --- Additional charges -------------------------------------------------------

export interface EditorCharge {
  key: string;
  name: string;
  amount: string;
  taxRate: string;
}

let chargeCounter = 0;
const chargeKey = () => `charge-${++chargeCounter}`;

export const CHARGE_SUGGESTIONS = ["Shipping charges", "Packing charges", "Delivery charges", "Installation"];

export function chargesFrom(existing?: BillingDocument): EditorCharge[] {
  return (existing?.charges ?? []).map((c) => ({
    key: chargeKey(),
    name: c.name,
    amount: c.amount,
    taxRate: String(Number(c.taxRate)),
  }));
}

/**
 * A typed amount as the server wants it: no thousands commas, and no dot left
 * at the end, so "1,500." reads as "1500".
 */
export function cleanAmount(raw: string): string {
  return raw.trim().replace(/,/g, "").replace(/\.$/, "");
}

/** Up to 12 digits of rupees and 2 of paise, as the server accepts. */
const AMOUNT_RE = /^\d{1,12}(\.\d{1,2})?$/;

export const AMOUNT_HINT = "enter an amount like 250 or 12.5";

/** Whether a typed amount is one we can save. Empty counts as unreadable. */
export function isAmount(raw: string): boolean {
  return AMOUNT_RE.test(cleanAmount(raw));
}

/** What the arithmetic can use, while a field is half-typed. */
export function chargesForCalc(charges: EditorCharge[]) {
  return charges.map((c) => ({
    name: c.name,
    amount: isAmount(c.amount) ? cleanAmount(c.amount) : "0",
    taxRate: c.taxRate,
  }));
}

function amountItemsError(items: ReadonlyArray<{ name: string; amount: string }>, fallbackLabel: string): string | null {
  const i = items.findIndex((item) => !isAmount(item.amount));
  const item = i >= 0 ? items.at(i) : undefined;
  if (!item) return null;
  return `${item.name.trim() || `${fallbackLabel} ${i + 1}`}: ${AMOUNT_HINT}`;
}

/** The first charge whose amount cannot be saved, as a message naming it. */
export function chargesError(charges: EditorCharge[]): string | null {
  return amountItemsError(charges, "Charge");
}

// --- Non-GST expenses / reimbursements ---------------------------------------

export interface EditorExpense {
  key: string;
  name: string;
  amount: string;
}

let expenseCounter = 0;
const expenseKey = () => `expense-${++expenseCounter}`;

export const EXPENSE_SUGGESTIONS = ["Govt. filing fee", "Stamp duty", "Registration fee", "Courier"];

export function expensesFrom(existing?: BillingDocument): EditorExpense[] {
  return (existing?.expenses ?? []).map((e) => ({
    key: expenseKey(),
    name: e.name,
    amount: e.amount,
  }));
}

export function expensesForCalc(expenses: EditorExpense[]) {
  return expenses.map((e) => ({
    name: e.name,
    amount: isAmount(e.amount) ? cleanAmount(e.amount) : "0",
  }));
}

export function expensesError(expenses: EditorExpense[]): string | null {
  return amountItemsError(expenses, "Expense");
}

export function ExpensesEditor({
  expenses,
  onChange,
  currency = DEFAULT_CURRENCY,
}: {
  expenses: EditorExpense[];
  onChange: (next: EditorExpense[]) => void;
  currency?: string;
}) {
  const update = (key: string, patch: Partial<EditorExpense>) =>
    onChange(expenses.map((e) => (e.key === key ? { ...e, ...patch } : e)));
  const add = (name = "") => onChange([...expenses, { key: expenseKey(), name, amount: "" }]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-medium">Expenses paid on behalf of customer (non-GST)</div>
          <p className="text-xs text-muted-foreground">
            Fees or disbursements added after GST. Excluded from taxable value and GST.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {EXPENSE_SUGGESTIONS.filter((s) => !expenses.some((e) => e.name === s)).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground hover:text-foreground"
            >
              + {s}
            </button>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => add()} disabled={expenses.length >= 20}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Expense
          </Button>
        </div>
      </div>
      {expenses.map((e, i) => {
        const bad = e.amount.trim() !== "" && !isAmount(e.amount);
        const amt = isAmount(e.amount) ? cleanAmount(e.amount) : "0";
        return (
          <div key={e.key} className="grid grid-cols-[1fr_7rem_6rem_6.5rem_auto] items-center gap-2">
            <input
              className={fieldClass}
              placeholder="Expense or fee name"
              maxLength={60}
              value={e.name}
              onChange={(ev) => update(e.key, { name: ev.target.value })}
            />
            <input
              className={cn(fieldClass, bad && "border-destructive")}
              inputMode="decimal"
              placeholder="Amount"
              aria-label="Expense amount"
              aria-invalid={bad}
              value={e.amount}
              onChange={(ev) => update(e.key, { amount: ev.target.value })}
            />
            <span className="text-center text-xs text-muted-foreground">No GST</span>
            <span className="text-right text-sm tabular-nums">{formatCurrency(amt, currency)}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove ${e.name || "expense"}`}
              onClick={() => onChange(expenses.filter((x) => x.key !== e.key))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
            {bad && (
              <p className="col-span-full text-xs text-destructive">
                {e.name.trim() || `Expense ${i + 1}`}: {AMOUNT_HINT}.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ChargesEditor({
  charges,
  onChange,
  computed,
  currency = DEFAULT_CURRENCY,
}: {
  charges: EditorCharge[];
  onChange: (next: EditorCharge[]) => void;
  computed: ChargeAmounts[];
  currency?: string;
}) {
  const update = (key: string, patch: Partial<EditorCharge>) =>
    onChange(charges.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const add = (name = "") => onChange([...charges, { key: chargeKey(), name, amount: "", taxRate: "18" }]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium">Additional charges</div>
        <div className="flex flex-wrap gap-1.5">
          {CHARGE_SUGGESTIONS.filter((s) => !charges.some((c) => c.name === s)).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground hover:text-foreground"
            >
              + {s}
            </button>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => add()} disabled={charges.length >= 10}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Charge
          </Button>
        </div>
      </div>
      {charges.map((c, i) => {
        // Half-typed or empty is left alone until there is something to judge.
        const bad = c.amount.trim() !== "" && !isAmount(c.amount);
        return (
        <div key={c.key} className="grid grid-cols-[1fr_7rem_6rem_6.5rem_auto] items-center gap-2">
          <input
            className={fieldClass}
            placeholder="Charge name"
            maxLength={60}
            value={c.name}
            onChange={(e) => update(c.key, { name: e.target.value })}
          />
          <input
            className={cn(fieldClass, bad && "border-destructive")}
            inputMode="decimal"
            placeholder="Amount"
            aria-label="Amount before tax"
            aria-invalid={bad}
            value={c.amount}
            onChange={(e) => update(c.key, { amount: e.target.value })}
          />
          <SearchableSelect
            className={fieldClass}
            aria-label="GST rate"
            value={c.taxRate}
            onValueChange={(taxRate) => update(c.key, { taxRate })}
            options={TAX_RATE_OPTIONS}
            searchPlaceholder="Rate…"
          />
          <span className="text-right text-sm tabular-nums">{formatCurrency(computed[i]?.total ?? "0", currency)}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove ${c.name || "charge"}`}
            onClick={() => onChange(charges.filter((x) => x.key !== c.key))}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
          {bad && (
            <p className="col-span-full text-xs text-destructive">
              {c.name.trim() || `Charge ${i + 1}`}: {AMOUNT_HINT}.
            </p>
          )}
        </div>
        );
      })}
    </div>
  );
}

// --- Extra discount -----------------------------------------------------------

export interface ExtraDiscountState {
  mode: "amount" | "percent";
  value: string;
}

/** A percentage typed as "10%" counts as one, whichever toggle is on. */
function discountParts(d: ExtraDiscountState) {
  const raw = d.value.trim();
  const percent = d.mode === "percent" || raw.endsWith("%");
  return { percent, value: cleanAmount(raw.replace(/%$/, "")) };
}

/**
 * What is wrong with the extra discount as typed, or null when it can be
 * saved. Empty means no discount.
 */
export function extraDiscountError(d: ExtraDiscountState): string | null {
  const { percent, value } = discountParts(d);
  if (!value) return null;
  if (percent) {
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(value)) return "enter a percentage like 10 or 12.5";
    if (Number(value) > 100) return "it cannot be more than 100%";
    return null;
  }
  return AMOUNT_RE.test(value) ? null : AMOUNT_HINT;
}

/**
 * The discount in rupees, from an amount or a percentage of the taxable total
 * before it. It comes off before tax, so tax is not part of that base.
 * Anything unreadable counts as none here; extraDiscountError says why.
 */
export function extraDiscountAmount(d: ExtraDiscountState, taxableBefore: string): string {
  if (extraDiscountError(d)) return "0";
  const { percent, value } = discountParts(d);
  const scaled = parseScaled(value || "0", 2) ?? 0;
  if (!percent) return formatPaise(scaled);
  return formatPaise(Math.round((toPaise(taxableBefore) * scaled) / 10000));
}

export function ExtraDiscountField({
  value,
  onChange,
  amount,
  currency = DEFAULT_CURRENCY,
}: {
  value: ExtraDiscountState;
  onChange: (next: ExtraDiscountState) => void;
  amount: string;
  currency?: string;
}) {
  const error = extraDiscountError(value);
  const percent = discountParts(value).percent;
  const symbol = currencyMeta(currency).symbol;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-muted-foreground">
        <span>Extra discount</span>
        <div className="flex items-center gap-1">
          <div className="inline-flex rounded-md border p-0.5">
            {(["amount", "percent"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChange({ mode: m, value: "" })}
                className={cn(
                  "rounded px-1.5 text-xs",
                  value.mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                )}
              >
                {m === "amount" ? symbol : "%"}
              </button>
            ))}
          </div>
          <input
            className={cn(fieldClass, "h-7 w-20 text-right", error && "border-destructive")}
            inputMode="decimal"
            placeholder="0"
            aria-label="Extra discount"
            aria-invalid={!!error}
            value={value.value}
            onChange={(e) => onChange({ ...value, value: e.target.value })}
          />
          {percent && !error && Number(amount) > 0 && (
            <span className="text-xs tabular-nums">−{formatCurrency(amount, currency)}</span>
          )}
        </div>
      </div>
      {error && <p className="text-right text-xs text-destructive">{error[0].toUpperCase() + error.slice(1)}.</p>}
    </div>
  );
}

// --- Transport and e-way bill ------------------------------------------------

export interface TransportState {
  ewayBillNumber: string;
  ewayBillDate: string;
  vehicleNumber: string;
  transporterName: string;
  transporterId: string;
  distanceKm: string;
  mode: string;
  transportDocNumber: string;
  transportDocDate: string;
}

export function transportFrom(existing?: BillingDocument): TransportState {
  const t = existing?.transport;
  return {
    ewayBillNumber: t?.ewayBillNumber ?? "",
    ewayBillDate: t?.ewayBillDate ?? "",
    vehicleNumber: t?.vehicleNumber ?? "",
    transporterName: t?.transporterName ?? "",
    transporterId: t?.transporterId ?? "",
    distanceKm: t?.distanceKm ?? "",
    mode: t?.mode ?? "",
    transportDocNumber: t?.transportDocNumber ?? "",
    transportDocDate: t?.transportDocDate ?? "",
  };
}

export function transportInput(t: TransportState) {
  return Object.values(t).some((v) => v.trim()) ? t : null;
}

export function TransportFields({
  value,
  onChange,
  open,
  onOpenChange,
  total,
  exchangeRate = "1",
  hasGoods,
  interStateJobWork = false,
}: {
  value: TransportState;
  onChange: (next: TransportState) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  total: string;
  exchangeRate?: string;
  hasGoods: boolean;
  /** Job work to another State: Rule 138 asks for an e-way bill whatever the value. */
  interStateJobWork?: boolean;
}) {
  const set = (k: keyof TransportState) => (e: { target: { value: string } }) =>
    onChange({ ...value, [k]: e.target.value });
  const inrPaise = scaleToInrPaise(toPaise(total), exchangeRate);
  const needsEway =
    hasGoods && (inrPaise > EWAY_BILL_THRESHOLD * 100 || interStateJobWork) && !value.ewayBillNumber.trim();

  return (
    <div className="rounded-xl border bg-card p-4">
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold"
      >
        <span className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-muted-foreground" /> E-way bill & transport
          <span className="font-normal text-muted-foreground">(optional)</span>
        </span>
        <span className="text-xs font-normal text-primary">{open ? "Hide" : "Add"}</span>
      </button>
      {needsEway && (
        <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
          {interStateJobWork
            ? "Goods sent for job work to another State need an e-way bill whatever their value."
            : "Goods over ₹50,000 usually move with an e-way bill."}{" "}
          Generate it on ewaybillgst.gov.in and add the number here.
        </p>
      )}
      {open && (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block text-sm font-medium">
            Mode of transport
            <SearchableSelect
              className={`mt-1 ${fieldClass}`}
              value={value.mode}
              onValueChange={(mode) => onChange({ ...value, mode })}
              options={[{ value: "", label: "Not set" }, ...TRANSPORT_MODES.map((m) => ({ value: m.value, label: m.label }))]}
            />
          </label>
          <label className="block text-sm font-medium">
            {transportDocLabel(value.mode)}
            <Input
              className="mt-1 uppercase"
              maxLength={15}
              value={value.transportDocNumber}
              onChange={(e) => onChange({ ...value, transportDocNumber: e.target.value.toUpperCase().replace(/[^A-Z0-9/-]/g, "") })}
            />
            {value.mode && value.mode !== "road" && !value.transportDocNumber.trim() && (
              <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                The e-way bill needs it for rail, air and ship.
              </span>
            )}
          </label>
          <label className="block text-sm font-medium">
            {transportDocLabel(value.mode).replace(/ number$/, "")} date
            <Input type="date" className="mt-1" value={value.transportDocDate} onChange={set("transportDocDate")} />
          </label>
          <label className="block text-sm font-medium">
            E-way bill number
            <Input
              className="mt-1"
              inputMode="numeric"
              maxLength={12}
              placeholder="12 digits"
              value={value.ewayBillNumber}
              onChange={(e) => onChange({ ...value, ewayBillNumber: e.target.value.replace(/\D/g, "") })}
            />
          </label>
          <label className="block text-sm font-medium">
            E-way bill date
            <Input type="date" className="mt-1" value={value.ewayBillDate} onChange={set("ewayBillDate")} />
          </label>
          <label className="block text-sm font-medium">
            Vehicle number
            <Input
              className="mt-1 uppercase"
              maxLength={15}
              placeholder="KA01AB1234"
              value={value.vehicleNumber}
              onChange={set("vehicleNumber")}
            />
          </label>
          <label className="block text-sm font-medium">
            Transporter name
            <Input className="mt-1" maxLength={100} value={value.transporterName} onChange={set("transporterName")} />
          </label>
          <label className="block text-sm font-medium">
            Transporter ID / GSTIN
            <Input
              className="mt-1 uppercase"
              maxLength={15}
              value={value.transporterId}
              onChange={(e) => onChange({ ...value, transporterId: e.target.value.toUpperCase() })}
            />
          </label>
          <label className="block text-sm font-medium">
            Distance (km)
            <Input
              className="mt-1"
              inputMode="numeric"
              maxLength={4}
              value={value.distanceKm}
              onChange={(e) => onChange({ ...value, distanceKm: e.target.value.replace(/\D/g, "") })}
            />
          </label>
        </div>
      )}
    </div>
  );
}

// --- Number -------------------------------------------------------------------

/** A typed number cut to what GST allows: letters, digits, "-" and "/", up to 16. */
export function cleanNumber(raw: string): string {
  return raw.replace(/[^A-Za-z0-9/-]/g, "").slice(0, MAX_DOCUMENT_NUMBER_LENGTH);
}

/** The document number: the next in the series, or one typed by hand. */
export function NumberField({
  label,
  value,
  onChange,
  next,
  issued,
  locked = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** The next automatic number, shown as the placeholder. */
  next?: string;
  /** Already numbered: changing it renumbers the document. */
  issued: boolean;
  /** Shown but not editable: only owners and admins renumber an issued document. */
  locked?: boolean;
}) {
  return (
    <label className="block text-sm font-medium">
      {label} number
      <Input
        className="mt-1 font-mono"
        maxLength={MAX_DOCUMENT_NUMBER_LENGTH}
        placeholder={next ?? "Automatic"}
        value={value}
        disabled={locked}
        onChange={(e) => onChange(cleanNumber(e.target.value))}
      />
      <span className="mt-1 block text-xs font-normal text-muted-foreground">
        {locked
          ? "Only owners and admins can change the number of an issued document."
          : issued
            ? "Change it only to correct a mistake; numbers must stay unique."
            : value
              ? // Not yet numbered means it can still be saved as a draft, which
                // drops a typed number: drafts are numbered only when issued.
                "Typed by hand; it must not be used already. Issue now to use it: saving as a draft does not keep it."
              : `Leave empty for the next number${next ? `, ${next}` : ""}. Up to ${MAX_DOCUMENT_NUMBER_LENGTH} letters, numbers, - or /.`}
      </span>
    </label>
  );
}
