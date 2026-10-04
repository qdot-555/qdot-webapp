"use client";

import { useState } from "react";
import Link from "next/link";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { FOREIGN_COUNTRY, GST_STATES, gstStateLabel } from "@/lib/billing/gst-states";
import {
  MAX_PREFIX_LENGTH,
  billingSettingsSchema,
  formatDocumentNumber,
  type BillingSettings,
} from "@/lib/billing/settings";
import { SignatureField } from "./SignatureField";
import { useBillingSettings, useSaveBillingSettings } from "./hooks";

/** GST caps a number at 16 characters, and the year and count take 11 of them. */
const PREFIX_HINT = `Up to ${MAX_PREFIX_LENGTH} characters, so numbers stay within the 16 GST allows.`;

const selectClass =
  "mt-1 block h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

export function BillingSettingsForm() {
  const { data, isLoading, error } = useBillingSettings();
  const save = useSaveBillingSettings();
  const [form, setForm] = useState<BillingSettings | null>(null);
  // The settings the form was filled from. When the query brings a different
  // object (a refetch that changed something, or another workspace's settings)
  // the form starts again from it, so a save never writes stale values back.
  const [source, setSource] = useState<BillingSettings | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  if (data && data.settings !== source) {
    setSource(data.settings);
    setForm(data.settings);
    setFormError(null);
  }

  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  if (isLoading || !data || !form || data.settings !== source) return <Skeleton className="h-96 rounded-xl" />;

  const readOnly = !data.canManage;
  const seller = data.seller;
  const set = <K extends keyof BillingSettings>(key: K, value: BillingSettings[K]) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));
  const setBank = (key: keyof BillingSettings["bank"], value: string) =>
    setForm((f) => (f ? { ...f, bank: { ...f.bank, [key]: value } } : f));

  const submit = async () => {
    setFormError(null);
    const parsed = billingSettingsSchema.safeParse(form);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setFormError(`${issue?.path.join(" › ") || "Settings"}: ${issue?.message ?? "check the values"}`);
      return;
    }
    try {
      await save.mutateAsync(parsed.data);
      setForm(parsed.data);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Could not save");
    }
  };

  const num = (v: string) => Math.max(0, Math.min(365, Math.trunc(Number(v) || 0)));

  return (
    <div className="max-w-3xl space-y-6">
      {readOnly && (
        <p className="rounded-lg border bg-muted/40 px-4 py-2 text-sm text-muted-foreground">
          Only owners and admins can change billing settings.
        </p>
      )}

      <section className="rounded-xl border bg-card p-5">
        <h3 className="font-semibold">Your business on invoices</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Name, address, GSTIN and logo come from the{" "}
          <Link href="/settings/organization" className="text-primary underline">
            organization profile
          </Link>
          .
        </p>
        <div className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
          <div>
            <span className="text-muted-foreground">Name: </span>
            {seller.name || "—"}
          </div>
          <div>
            <span className="text-muted-foreground">GSTIN: </span>
            {seller.gstin || "—"}
          </div>
          <div className="sm:col-span-2">
            <span className="text-muted-foreground">Address: </span>
            {seller.address || "—"}
          </div>
          <div>
            <span className="text-muted-foreground">GST state: </span>
            {seller.stateCode ? gstStateLabel(seller.stateCode) : "Not set"}
          </div>
        </div>
      </section>

      <fieldset disabled={readOnly} className="space-y-6">
        <section className="rounded-xl border bg-card p-5">
          <h3 className="font-semibold">Numbering and defaults</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Invoice prefix
              <Input
                className="mt-1"
                maxLength={MAX_PREFIX_LENGTH}
                value={form.invoicePrefix}
                onChange={(e) => set("invoicePrefix", e.target.value)} />
              <span className="mt-1 block text-xs font-normal text-muted-foreground">
                e.g. {formatDocumentNumber(form.invoicePrefix || "INV", "2026-27", 1)}. {PREFIX_HINT}
              </span>
            </label>
            <label className="block text-sm font-medium">
              Quotation prefix
              <Input
                className="mt-1"
                maxLength={MAX_PREFIX_LENGTH}
                value={form.quotationPrefix}
                onChange={(e) => set("quotationPrefix", e.target.value)} />
              <span className="mt-1 block text-xs font-normal text-muted-foreground">
                e.g. {formatDocumentNumber(form.quotationPrefix || "QT", "2026-27", 1)}. {PREFIX_HINT}
              </span>
            </label>
            <label className="block text-sm font-medium">
              Your GST state
              <select className={selectClass} value={form.stateCode} onChange={(e) => set("stateCode", e.target.value)}>
                <option value="">From company GSTIN</option>
                {/* "Foreign Country" is a place of supply for exports, never the seller's state. */}
                {GST_STATES.filter((s) => s.code !== FOREIGN_COUNTRY).map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </label>
            <div />
            <label className="block text-sm font-medium">
              Invoice due after (days)
              <Input
                className="mt-1"
                type="number"
                min={0}
                max={365}
                value={form.defaultDueDays}
                onChange={(e) => set("defaultDueDays", num(e.target.value))}
              />
            </label>
            <label className="block text-sm font-medium">
              Quotation valid for (days)
              <Input
                className="mt-1"
                type="number"
                min={0}
                max={365}
                value={form.quotationValidDays}
                onChange={(e) => set("quotationValidDays", num(e.target.value))}
              />
            </label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Checkbox checked={form.roundOff} onCheckedChange={(c) => set("roundOff", c === true)} />
              Round totals to the nearest rupee
            </label>
          </div>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h3 className="font-semibold">Default notes and terms</h3>
          <div className="mt-4 grid gap-4">
            <label className="block text-sm font-medium">
              Notes
              <Textarea className="mt-1" rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
            </label>
            <label className="block text-sm font-medium">
              Terms and conditions
              <Textarea className="mt-1" rows={4} value={form.terms} onChange={(e) => set("terms", e.target.value)} />
            </label>
          </div>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h3 className="font-semibold">Bank and UPI details</h3>
          <p className="mt-1 text-sm text-muted-foreground">Printed on invoices so customers know where to pay.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Account name
              <Input className="mt-1" value={form.bank.accountName} onChange={(e) => setBank("accountName", e.target.value)} />
            </label>
            <label className="block text-sm font-medium">
              Account number
              <Input className="mt-1" value={form.bank.accountNumber} onChange={(e) => setBank("accountNumber", e.target.value)} />
            </label>
            <label className="block text-sm font-medium">
              IFSC
              <Input
                className="mt-1"
                value={form.bank.ifsc}
                onChange={(e) => setBank("ifsc", e.target.value.toUpperCase())}
              />
            </label>
            <label className="block text-sm font-medium">
              Bank name
              <Input className="mt-1" value={form.bank.bankName} onChange={(e) => setBank("bankName", e.target.value)} />
            </label>
            <label className="block text-sm font-medium">
              Branch
              <Input className="mt-1" value={form.bank.branch} onChange={(e) => setBank("branch", e.target.value)} />
            </label>
            <label className="block text-sm font-medium">
              UPI ID
              <Input className="mt-1" value={form.bank.upiId} onChange={(e) => setBank("upiId", e.target.value.trim())} />
            </label>
          </div>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <h3 className="font-semibold">Signature</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Printed above &ldquo;Authorised signatory&rdquo; on every invoice and quotation. A photo of a signature on
            white paper works; it is shrunk to fit.
          </p>
          <div className="mt-4">
            <SignatureField
              value={form.signatureUrl}
              onChange={(v) => set("signatureUrl", v)}
              disabled={readOnly}
            />
          </div>
        </section>
      </fieldset>

      {formError && <p className="text-sm text-destructive">{formError}</p>}
      {!readOnly && (
        <div className="flex justify-end">
          <Button onClick={submit} disabled={save.isPending}>
            {save.isPending && <LoadingSpinner size="sm" className="mr-1.5" />}
            Save settings
          </Button>
        </div>
      )}
    </div>
  );
}
