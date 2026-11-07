"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { cn } from "@/lib/utils";
import type { BillingRegistration } from "@/lib/billing/registrations";
import type { SeriesSummary } from "@/lib/billing/series-server";
import {
  MAX_DOCUMENT_NUMBER_LENGTH,
  MAX_PREFIX_LENGTH,
  MAX_SERIES_ENTRIES,
  MAX_SUFFIX_LENGTH,
  SERIES_DOC_TYPES,
  SERIES_DOC_TYPE_LABELS,
  formatDocumentNumber,
  type BillingSettings,
  type PrefixEntry,
  type SeriesDocType,
  type SuffixEntry,
} from "@/lib/billing/settings";
import { useSetNextNumber } from "../hooks";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { SettingsSection, selectClass } from "./controls";

const randomId = (kind: "px" | "sx") => `${kind}_${Math.random().toString(36).slice(2, 10)}`;

/** Prefixes and suffixes for each numbered document type, and each series' next number. */
export function NumberingTab({
  form,
  saved,
  onChange,
  registrations,
  series,
  fy,
  readOnly,
}: {
  form: BillingSettings;
  /** The settings as last saved: a series' next number can be set only once its prefix is saved. */
  saved: BillingSettings;
  onChange: (next: BillingSettings) => void;
  registrations: BillingRegistration[];
  series: SeriesSummary[];
  fy: string;
  readOnly: boolean;
}) {
  return (
    <div className="space-y-6">
      {SERIES_DOC_TYPES.map((docType) => (
        <SeriesCard
          key={docType}
          docType={docType}
          form={form}
          saved={saved}
          onChange={onChange}
          registrations={registrations}
          series={series}
          fy={fy}
          readOnly={readOnly}
        />
      ))}
      <SettingsSection title="Quotation numbers" description="Quotations number from one prefix.">
        <label className="block max-w-xs text-sm font-medium">
          Quotation prefix
          <Input
            className="mt-1"
            maxLength={MAX_PREFIX_LENGTH}
            value={form.quotationPrefix}
            disabled={readOnly}
            onChange={(e) => onChange({ ...form, quotationPrefix: e.target.value.toUpperCase() })}
          />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            Next: {series.find((s) => s.docType === "quotation")?.number ?? formatDocumentNumber(form.quotationPrefix || "QT", fy, 1)}
          </span>
        </label>
      </SettingsSection>
    </div>
  );
}

function SeriesCard({
  docType,
  form,
  saved,
  onChange,
  registrations,
  series,
  fy,
  readOnly,
}: {
  docType: SeriesDocType;
  form: BillingSettings;
  saved: BillingSettings;
  onChange: (next: BillingSettings) => void;
  registrations: BillingRegistration[];
  series: SeriesSummary[];
  fy: string;
  readOnly: boolean;
}) {
  const label = SERIES_DOC_TYPE_LABELS[docType];
  const prefixes = form.prefixes[docType];
  const suffixes = form.suffixes[docType];
  const defaultSuffix = suffixes.find((s) => s.isDefault)?.value ?? "";
  const multiGstin = registrations.length > 1;
  const regLabel = (id: string | null) => registrations.find((r) => r.id === id)?.label ?? "Primary GSTIN";

  const setPrefixes = (list: PrefixEntry[]) =>
    onChange({ ...form, prefixes: { ...form.prefixes, [docType]: list } });
  const setSuffixes = (list: SuffixEntry[]) =>
    onChange({ ...form, suffixes: { ...form.suffixes, [docType]: list } });
  const updatePrefix = (id: string, patch: Partial<PrefixEntry>) =>
    setPrefixes(prefixes.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  /** One default per GSTIN: choosing one clears the others on that GSTIN. */
  const makeDefault = (entry: PrefixEntry) =>
    setPrefixes(
      prefixes.map((p) =>
        (p.registrationId ?? null) === (entry.registrationId ?? null) ? { ...p, isDefault: p.id === entry.id } : p
      )
    );
  const addPrefix = () =>
    setPrefixes([
      ...prefixes,
      {
        id: randomId("px"),
        value: "",
        registrationId: null,
        isDefault: !prefixes.some((p) => p.registrationId === null),
      },
    ]);
  const removePrefix = (entry: PrefixEntry) => {
    const rest = prefixes.filter((p) => p.id !== entry.id);
    const reg = entry.registrationId ?? null;
    // The GSTIN's default removed: the next prefix on it takes over.
    if (entry.isDefault) {
      const heir = rest.find((p) => (p.registrationId ?? null) === reg);
      if (heir) return setPrefixes(rest.map((p) => (p.id === heir.id ? { ...p, isDefault: true } : p)));
    }
    setPrefixes(rest);
  };

  return (
    <SettingsSection
      title={`${label} numbers`}
      description={`Each prefix${multiGstin ? " on each GSTIN" : ""} is its own series this financial year, written PREFIX/YY-YY/NNNN with the default suffix after it. GST allows ${MAX_DOCUMENT_NUMBER_LENGTH} characters.`}
    >
      <div className="text-sm font-medium">Prefixes</div>
      <div className="mt-2 space-y-2">
        {prefixes.map((p) => {
          const savedEntry = saved.prefixes[docType].find(
            (s) => s.id === p.id && s.value === p.value && (s.registrationId ?? null) === (p.registrationId ?? null)
          );
          const summary = savedEntry ? series.find((s) => s.docType === docType && s.prefixId === p.id) : undefined;
          const sample = `${formatDocumentNumber(p.value || "PREFIX", fy, summary?.sequence ?? 1)}${defaultSuffix}`;
          return (
            <div key={p.id} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-end gap-3">
                <label className="block w-28 text-xs text-muted-foreground">
                  Prefix
                  <Input
                    className="mt-1"
                    aria-label={`${label} prefix`}
                    maxLength={MAX_PREFIX_LENGTH}
                    value={p.value}
                    disabled={readOnly}
                    onChange={(e) => updatePrefix(p.id, { value: e.target.value.toUpperCase() })}
                  />
                </label>
                {multiGstin && (
                  <label className="block min-w-[14rem] flex-1 text-xs text-muted-foreground">
                    GSTIN
                    <SearchableSelect
                      className={selectClass}
                      value={p.registrationId ?? ""}
                      disabled={readOnly}
                      onValueChange={(v) => updatePrefix(p.id, { registrationId: v || null, isDefault: false })}
                      options={registrations.map((r) => ({
                        value: r.id ?? "",
                        label: `${r.label}${r.id === null ? " — primary" : ""}`,
                      }))}
                      searchPlaceholder="GSTIN or state…"
                    />
                  </label>
                )}
                <label className="flex items-center gap-2 pb-2 text-sm">
                  <input
                    type="radio"
                    name={`default-prefix-${docType}-${p.registrationId ?? "primary"}`}
                    checked={p.isDefault}
                    disabled={readOnly}
                    onChange={() => makeDefault(p)}
                  />
                  Default{multiGstin ? ` for ${regLabel(p.registrationId)}` : ""}
                </label>
                {!readOnly && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="ml-auto"
                    aria-label={`Remove prefix ${p.value || "(empty)"}`}
                    onClick={() => removePrefix(p)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <div
                className={cn(
                  "mt-2 text-xs",
                  sample.length > MAX_DOCUMENT_NUMBER_LENGTH ? "text-destructive" : "text-muted-foreground"
                )}
              >
                Next number looks like {sample} ({sample.length} of {MAX_DOCUMENT_NUMBER_LENGTH} characters)
              </div>
              {summary ? (
                <NextNumberRow docType={docType} summary={summary} readOnly={readOnly} />
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">Save settings to set this prefix&apos;s next number.</p>
              )}
            </div>
          );
        })}
      </div>
      {!readOnly && (
        <Button
          size="sm"
          variant="outline"
          className="mt-2"
          onClick={addPrefix}
          disabled={prefixes.length >= MAX_SERIES_ENTRIES}
        >
          <Plus className="mr-1 h-4 w-4" /> Add prefix
        </Button>
      )}

      <div className="mt-6 text-sm font-medium">Suffixes</div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Up to {MAX_SUFFIX_LENGTH} characters, added after the running number. Leave the list empty for none.
      </p>
      <div className="mt-2 space-y-2">
        {suffixes.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
            <Input
              className="w-28"
              aria-label={`${label} suffix`}
              maxLength={MAX_SUFFIX_LENGTH}
              value={s.value}
              disabled={readOnly}
              onChange={(e) => setSuffixes(suffixes.map((x) => (x.id === s.id ? { ...x, value: e.target.value } : x)))}
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={s.isDefault}
                disabled={readOnly}
                onChange={(e) =>
                  setSuffixes(suffixes.map((x) => ({ ...x, isDefault: x.id === s.id ? e.target.checked : false })))
                }
              />
              Default
            </label>
            {!readOnly && (
              <Button
                size="icon"
                variant="ghost"
                className="ml-auto"
                aria-label={`Remove suffix ${s.value || "(empty)"}`}
                onClick={() => setSuffixes(suffixes.filter((x) => x.id !== s.id))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        ))}
      </div>
      {!readOnly && (
        <Button
          size="sm"
          variant="outline"
          className="mt-2"
          disabled={suffixes.length >= MAX_SERIES_ENTRIES}
          onClick={() =>
            setSuffixes([...suffixes, { id: randomId("sx"), value: "", isDefault: suffixes.length === 0 }])
          }
        >
          <Plus className="mr-1 h-4 w-4" /> Add suffix
        </Button>
      )}
    </SettingsSection>
  );
}

function NextNumberRow({
  docType,
  summary,
  readOnly,
}: {
  docType: SeriesDocType;
  summary: SeriesSummary;
  readOnly: boolean;
}) {
  const setNext = useSetNextNumber();
  const [value, setValue] = useState(String(summary.sequence));
  const [error, setError] = useState<string | null>(null);
  // A new summary after a save or another change: start from it.
  const [from, setFrom] = useState(summary.sequence);
  if (from !== summary.sequence) {
    setFrom(summary.sequence);
    setValue(String(summary.sequence));
  }

  const submit = async () => {
    setError(null);
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1) return setError("The next number must be 1 or more.");
    try {
      await setNext.mutateAsync({ docType, prefixId: summary.prefixId!, nextNumber: n });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not set the next number");
    }
  };

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block w-32 text-xs text-muted-foreground">
          Next number
          <Input
            className="mt-1"
            type="number"
            min={1}
            max={9999}
            value={value}
            disabled={readOnly || setNext.isPending}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
          />
        </label>
        {!readOnly && (
          <Button
            size="sm"
            variant="secondary"
            onClick={submit}
            disabled={setNext.isPending || value === String(summary.sequence)}
          >
            {setNext.isPending && <LoadingSpinner size="sm" className="mr-1.5" />}
            Set next number
          </Button>
        )}
        <span className="pb-2 text-xs text-muted-foreground">Next: {summary.number}</span>
      </div>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}
