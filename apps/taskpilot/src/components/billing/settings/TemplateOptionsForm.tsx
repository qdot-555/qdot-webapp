"use client";

import { Input } from "@/components/ui/input";
import {
  BRANDING_LABELS,
  COLUMN_DESCRIPTIONS,
  DISPLAY_SWITCH_LABELS,
  FONT_SIZE_OPTIONS,
  LAYOUT_LABELS,
  ORIENTATION_OPTIONS,
  PAPER_SIZE_OPTIONS,
  PRICE_DECIMALS_LABEL,
} from "@/lib/billing/template-labels";
import {
  COLUMN_KEYS,
  type BrandingOptions,
  type DisplayOptions,
  type LayoutOptions,
  type TemplateOptions,
} from "@/lib/billing/templates";
import { SegmentedChoice, SettingsSection, SwitchRow, selectClass } from "./controls";

type DisplaySwitch = keyof typeof DISPLAY_SWITCH_LABELS;

const DISPLAY_GROUPS: Array<{ title: string; keys: DisplaySwitch[] }> = [
  {
    title: "Lines",
    keys: [
      "showProductImages",
      "showProductDescription",
      "hideQuantity",
      "quantityThreeDecimals",
      "hideDiscount",
      "discountColumn",
      "hideHsn",
      "showHsnSummary",
    ],
  },
  { title: "Totals and payments", keys: ["showDueDate", "showPayments", "showRoundOff", "showAmountDue"] },
  {
    title: "Company and parties",
    keys: ["showCompanyDetails", "showBrandName", "showDispatchAddress", "showReceiverSignature"],
  },
  {
    title: "Transport",
    keys: ["showEwayBillNumber", "showEwayBillDate", "showVehicleNumber", "showTransporter", "showDistance"],
  },
];

const MARGINS = ["marginTop", "marginBottom", "marginLeft", "marginRight"] as const;

const clampMargin = (v: string) => Math.max(0, Math.min(40, Math.trunc(Number(v) || 0)));

/** Display, layout and branding for the template that is open. */
export function TemplateOptionsForm({
  options,
  onChange,
  disabled,
}: {
  options: TemplateOptions;
  onChange: (options: TemplateOptions) => void;
  disabled?: boolean;
}) {
  const setDisplay = <K extends keyof DisplayOptions>(key: K, value: DisplayOptions[K]) =>
    onChange({ ...options, display: { ...options.display, [key]: value } });
  const setLayout = <K extends keyof LayoutOptions>(key: K, value: LayoutOptions[K]) =>
    onChange({ ...options, layout: { ...options.layout, [key]: value } });
  const setBranding = <K extends keyof BrandingOptions>(key: K, value: BrandingOptions[K]) =>
    onChange({ ...options, branding: { ...options.branding, [key]: value } });

  return (
    <div className="space-y-6">
      <SettingsSection title="Display" description="What prints on the invoice.">
        <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
          {DISPLAY_GROUPS.map((group) => (
            <div key={group.title}>
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.title}</div>
              <div className="divide-y">
                {group.keys.map((key) => (
                  <SwitchRow
                    key={key}
                    label={DISPLAY_SWITCH_LABELS[key]}
                    checked={options.display[key]}
                    onChange={(c) => setDisplay(key, c)}
                    disabled={disabled}
                  />
                ))}
                {group.title === "Lines" && (
                  <label className="flex items-center justify-between gap-4 py-2 text-sm">
                    {PRICE_DECIMALS_LABEL}
                    <select
                      className={`${selectClass} mt-0 w-20`}
                      value={options.display.priceDecimals}
                      disabled={disabled}
                      onChange={(e) => setDisplay("priceDecimals", Number(e.target.value))}
                    >
                      {[2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </div>
          ))}
        </div>
      </SettingsSection>

      <SettingsSection title="Layout" description="The page and how the lines sit on it.">
        <div className="flex flex-wrap gap-6">
          <SegmentedChoice
            label={LAYOUT_LABELS.fontSize}
            value={options.layout.fontSize}
            options={FONT_SIZE_OPTIONS}
            onChange={(v) => setLayout("fontSize", v)}
            disabled={disabled}
          />
          <SegmentedChoice
            label={LAYOUT_LABELS.paperSize}
            value={options.layout.paperSize}
            options={PAPER_SIZE_OPTIONS}
            onChange={(v) => setLayout("paperSize", v)}
            disabled={disabled}
          />
          <SegmentedChoice
            label={LAYOUT_LABELS.orientation}
            value={options.layout.orientation}
            options={ORIENTATION_OPTIONS}
            onChange={(v) => setLayout("orientation", v)}
            disabled={disabled}
          />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-4">
          {MARGINS.map((key) => (
            <label key={key} className="block text-sm font-medium">
              {LAYOUT_LABELS[key]}
              <div className="mt-1 flex items-center gap-1.5">
                <Input
                  type="number"
                  min={0}
                  max={40}
                  value={options.layout[key]}
                  disabled={disabled}
                  onChange={(e) => setLayout(key, clampMargin(e.target.value))}
                />
                <span className="text-xs text-muted-foreground">mm</span>
              </div>
            </label>
          ))}
        </div>
        <div className="mt-2 grid gap-x-8 md:grid-cols-3">
          <SwitchRow
            label={LAYOUT_LABELS.repeatHeader}
            checked={options.layout.repeatHeader}
            onChange={(c) => setLayout("repeatHeader", c)}
            disabled={disabled}
          />
          <SwitchRow
            label={LAYOUT_LABELS.stripedRows}
            checked={options.layout.stripedRows}
            onChange={(c) => setLayout("stripedRows", c)}
            disabled={disabled}
          />
          <SwitchRow
            label={LAYOUT_LABELS.sectionTitles}
            hint="Group lines under the section typed on them."
            checked={options.layout.sectionTitles}
            onChange={(c) => setLayout("sectionTitles", c)}
            disabled={disabled}
          />
        </div>
      </SettingsSection>

      <SettingsSection title="Branding">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            {BRANDING_LABELS.accentColor}
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                aria-label={BRANDING_LABELS.accentColor}
                className="h-9 w-12 cursor-pointer rounded-md border bg-background p-1 disabled:opacity-50"
                value={options.branding.accentColor}
                disabled={disabled}
                onChange={(e) => setBranding("accentColor", e.target.value)}
              />
              <span className="font-mono text-xs text-muted-foreground">{options.branding.accentColor}</span>
            </div>
          </label>
          <label className="block text-sm font-medium">
            {BRANDING_LABELS.watermark}
            <Input
              className="mt-1"
              maxLength={40}
              value={options.branding.watermark}
              disabled={disabled}
              onChange={(e) => setBranding("watermark", e.target.value)}
            />
          </label>
          <label className="block text-sm font-medium sm:col-span-2">
            {BRANDING_LABELS.footerText}
            <Input
              className="mt-1"
              maxLength={200}
              value={options.branding.footerText}
              disabled={disabled}
              onChange={(e) => setBranding("footerText", e.target.value)}
            />
          </label>
        </div>
        <div className="mt-5 text-sm font-medium">{BRANDING_LABELS.columnLabels}</div>
        <div className="mt-2 grid gap-3 sm:grid-cols-4">
          {COLUMN_KEYS.map((key) => (
            <label key={key} className="block text-xs text-muted-foreground">
              {COLUMN_DESCRIPTIONS[key]}
              <Input
                className="mt-1"
                maxLength={24}
                value={options.branding.columnLabels[key]}
                disabled={disabled}
                onChange={(e) =>
                  setBranding("columnLabels", { ...options.branding.columnLabels, [key]: e.target.value })
                }
              />
            </label>
          ))}
        </div>
      </SettingsSection>
    </div>
  );
}
