"use client";

import { useState } from "react";
import Link from "next/link";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { gstStateLabel, gstStateOptions } from "@/lib/billing/gst-states";
import { billingSettingsInputSchema, type BillingSettings } from "@/lib/billing/settings";
import { LogoField, SignatureField } from "./SignatureField";
import { useBillingSettings, useSaveBillingSettings } from "./hooks";
import { CustomFieldsTab } from "./settings/CustomFieldsTab";
import { NumberingTab } from "./settings/NumberingTab";
import { TemplatesTab } from "./settings/TemplatesTab";
import { SettingsSection, selectClass } from "./settings/controls";
import { IfscInput } from "./settings/IfscInput";

// "Foreign Country" is a place of supply for exports, never the seller's state.
const SELLER_STATE_OPTIONS = [
  { value: "", label: "From company GSTIN" },
  ...gstStateOptions({ withForeign: false }),
];

const TABS = [
  { value: "templates", label: "Templates" },
  { value: "custom-fields", label: "Custom fields" },
  { value: "numbering", label: "Prefixes and suffixes" },
  { value: "notes", label: "Notes and terms" },
  { value: "business", label: "Business and bank" },
] as const;

type TabValue = (typeof TABS)[number]["value"];

/** The tab that holds a settings key, to open it when that key has a problem. */
function tabFor(key: PropertyKey | undefined): TabValue {
  switch (key) {
    case "invoiceTemplate":
    case "templateOptions":
    case "savedTemplates":
      return "templates";
    case "customFields":
      return "custom-fields";
    case "prefixes":
    case "suffixes":
    case "invoicePrefix":
    case "quotationPrefix":
      return "numbering";
    case "notes":
    case "terms":
    case "defaultDueDays":
    case "quotationValidDays":
      return "notes";
    default:
      return "business";
  }
}

export function BillingSettingsForm() {
  const { data, isLoading, error } = useBillingSettings();
  const save = useSaveBillingSettings();
  const [form, setForm] = useState<BillingSettings | null>(null);
  // The settings the form was filled from. When the query brings a different
  // object (a refetch that changed something, or another workspace's settings)
  // the form starts again from it, so a save never writes stale values back.
  const [source, setSource] = useState<BillingSettings | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabValue>("templates");

  if (data && data.settings !== source) {
    setSource(data.settings);
    setForm(data.settings);
    setFormError(null);
  }

  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  if (isLoading || !data || !form || data.settings !== source) return <Skeleton className="h-96 rounded-xl" />;

  const readOnly = !data.canManage;
  const seller = data.seller;
  const dirty = JSON.stringify(form) !== JSON.stringify(data.settings);
  const set = <K extends keyof BillingSettings>(key: K, value: BillingSettings[K]) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));
  const setBank = (key: keyof BillingSettings["bank"], value: string) =>
    setForm((f) => (f ? { ...f, bank: { ...f.bank, [key]: value } } : f));

  const submit = async () => {
    setFormError(null);
    const parsed = billingSettingsInputSchema.safeParse(form);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setTab(tabFor(issue?.path[0]));
      setFormError(issue?.message ?? "Check the values.");
      return;
    }
    try {
      await save.mutateAsync(parsed.data as BillingSettings);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Could not save");
    }
  };

  const num = (v: string) => Math.max(0, Math.min(365, Math.trunc(Number(v) || 0)));

  return (
    <div className="space-y-6 pb-20">
      {readOnly && (
        <p className="rounded-lg border bg-muted/40 px-4 py-2 text-sm text-muted-foreground">
          Only owners and admins can change billing settings.
        </p>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabValue)}>
        <TabsList className="h-auto flex-wrap justify-start">
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="templates" className="mt-4">
          <TemplatesTab form={form} onChange={setForm} seller={seller} readOnly={readOnly} />
        </TabsContent>

        <TabsContent value="custom-fields" className="mt-4 max-w-4xl">
          <CustomFieldsTab fields={form.customFields} onChange={(v) => set("customFields", v)} readOnly={readOnly} />
        </TabsContent>

        <TabsContent value="numbering" className="mt-4 max-w-4xl">
          <NumberingTab
            form={form}
            saved={data.settings}
            onChange={setForm}
            registrations={data.registrations}
            series={data.series}
            fy={data.fy}
            readOnly={readOnly}
          />
        </TabsContent>

        <TabsContent value="notes" className="mt-4 max-w-3xl">
          <fieldset disabled={readOnly} className="space-y-6">
            <SettingsSection title="Notes and terms" description="Filled in on every new invoice and quotation; you can change them on each one.">
              <div className="grid gap-4">
                <label className="block text-sm font-medium">
                  Notes
                  <Textarea className="mt-1" rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
                </label>
                <label className="block text-sm font-medium">
                  Terms
                  <Textarea className="mt-1" rows={4} value={form.terms} onChange={(e) => set("terms", e.target.value)} />
                </label>
              </div>
            </SettingsSection>
            <SettingsSection title="Defaults">
              <div className="grid gap-4 sm:grid-cols-2">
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
            </SettingsSection>
          </fieldset>
        </TabsContent>

        <TabsContent value="business" className="mt-4 max-w-3xl space-y-6">
          <SettingsSection
            title="Your business on invoices"
            description={
              <>
                Name, address and GSTIN come from the{" "}
                <Link href="/settings/organization" className="text-primary underline">
                  organization profile
                </Link>
                .
              </>
            }
          >
            <div className="grid gap-1 text-sm sm:grid-cols-2">
              <div>
                <span className="text-muted-foreground">Name: </span>
                {seller.name || "—"}
              </div>
              <div>
                <span className="text-muted-foreground">GSTIN: </span>
                {seller.gstin || (data.gstStatus === "unregistered" ? "Not registered under GST" : "—")}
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
          </SettingsSection>

          <fieldset disabled={readOnly} className="space-y-6">
            <SettingsSection title="GST state">
              <label className="block max-w-sm text-sm font-medium">
                Your GST state
                <SearchableSelect
                  className={selectClass}
                  value={form.stateCode}
                  onValueChange={(v) => set("stateCode", v)}
                  options={SELLER_STATE_OPTIONS}
                  disabled={readOnly}
                  searchPlaceholder="Type a state or GST code…"
                />
              </label>
            </SettingsSection>

            <SettingsSection title="Bank and UPI details" description="Printed on invoices so customers know where to pay.">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">
                  Account holder name
                  <Input
                    className="mt-1"
                    placeholder="e.g. Acme Traders Pvt Ltd"
                    value={form.bank.accountName}
                    onChange={(e) => setBank("accountName", e.target.value)}
                  />
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">
                    Exactly as on your passbook or cheque. Customers enter it as the beneficiary name.
                  </span>
                </label>
                <label className="block text-sm font-medium">
                  Account number
                  <Input className="mt-1" value={form.bank.accountNumber} onChange={(e) => setBank("accountNumber", e.target.value)} />
                </label>
                <label className="block text-sm font-medium">
                  IFSC
                  <IfscInput
                    value={form.bank.ifsc}
                    onChange={(v) => setBank("ifsc", v)}
                    disabled={readOnly}
                    onFound={(b) =>
                      setForm((f) => (f ? { ...f, bank: { ...f.bank, bankName: b.bank, branch: b.branch } } : f))
                    }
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
            </SettingsSection>

            <SettingsSection
              title="Logo"
              description={
                <>
                  Printed at the top of every invoice, quotation and note. Use a PNG with a transparent background for the
                  best result; it is shrunk to fit. Without one, the logo URL from the organization profile is used
                  {!data.settings.logoUrl && seller.logoUrl ? " (shown faded below)" : ""}.
                </>
              }
            >
              <LogoField
                value={form.logoUrl}
                onChange={(v) => set("logoUrl", v)}
                disabled={readOnly}
                fallback={data.settings.logoUrl ? null : seller.logoUrl}
              />
            </SettingsSection>

            <SettingsSection
              title="Signature"
              description={
                <>
                  Printed above &ldquo;Authorised signatory&rdquo; on every invoice and quotation. A photo of a signature
                  on white paper works; it is shrunk to fit.
                </>
              }
            >
              <SignatureField value={form.signatureUrl} onChange={(v) => set("signatureUrl", v)} disabled={readOnly} />
            </SettingsSection>
          </fieldset>
        </TabsContent>
      </Tabs>

      {!readOnly && (
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 py-3 pl-4 pr-20 backdrop-blur sm:-mx-6 sm:pl-6 sm:pr-24">
        {/* Right padding keeps Save clear of the chat and assistant bubbles. */}
          {formError ? (
            <p className="mr-auto text-sm text-destructive">{formError}</p>
          ) : (
            dirty && <p className="mr-auto text-sm text-muted-foreground">You have unsaved changes.</p>
          )}
          {dirty && (
            <Button variant="ghost" onClick={() => {
                setForm(data.settings);
                setFormError(null);
              }}
              disabled={save.isPending}>
              Discard changes
            </Button>
          )}
          <Button onClick={submit} disabled={save.isPending || !dirty}>
            {save.isPending && <LoadingSpinner size="sm" className="mr-1.5" />}
            Save settings
          </Button>
        </div>
      )}
    </div>
  );
}
