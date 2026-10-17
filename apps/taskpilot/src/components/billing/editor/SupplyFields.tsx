"use client";

import { Input } from "@/components/ui/input";
import type { BillingRegistration } from "@/lib/billing/registrations";
import { SUFFIX_NONE, type PrefixEntry, type SuffixEntry } from "@/lib/billing/settings";
import { SUPPLY_TYPES, SUPPLY_TYPE_LABELS, type SupplyType } from "@/lib/billing/supply";

const fieldClass =
  "mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60";

/**
 * How the supply is taxed, which GSTIN supplies it, and which prefix and
 * suffix number it. Fixed once issued, and on a note, which follows its invoice.
 */
export function SupplyFields({
  supplyType,
  onSupplyType,
  registered,
  reverseChargeAllowed,
  supplyLocked,
  lutReference,
  onLutReference,
  registrations,
  registrationId,
  onRegistration,
  registrationLocked,
  prefixes,
  prefixId,
  onPrefix,
  suffixes,
  suffixId,
  onSuffix,
  numberingLocked,
}: {
  supplyType: SupplyType;
  onSupplyType: (v: SupplyType) => void;
  registered: boolean;
  reverseChargeAllowed: boolean;
  supplyLocked: boolean;
  lutReference: string;
  onLutReference: (v: string) => void;
  registrations: BillingRegistration[];
  registrationId: string;
  onRegistration: (id: string) => void;
  registrationLocked: boolean;
  /** Prefixes for the chosen GSTIN; empty when the type numbers from one prefix. */
  prefixes: PrefixEntry[];
  prefixId: string;
  onPrefix: (id: string) => void;
  suffixes: SuffixEntry[];
  suffixId: string;
  onSuffix: (id: string) => void;
  numberingLocked: boolean;
}) {
  // Without a GSTIN only a bill of supply; reverse charge only where the company allows it.
  const choices = SUPPLY_TYPES.filter((t) =>
    !registered ? t === "bill_of_supply" : t !== "reverse_charge" || reverseChargeAllowed || supplyType === t
  );
  const defaultSuffix = suffixes.find((s) => s.isDefault);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm font-medium">
        Supply type
        <select
          className={fieldClass}
          value={supplyType}
          disabled={supplyLocked || choices.length < 2}
          onChange={(e) => onSupplyType(e.target.value as SupplyType)}
        >
          {choices.map((t) => (
            <option key={t} value={t}>
              {SUPPLY_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        {!registered && (
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            Not registered under GST: this is a bill of supply, with no tax.
          </span>
        )}
      </label>
      {supplyType === "export_lut" && (
        <label className="block text-sm font-medium">
          LUT or bond reference
          <Input
            className="mt-1"
            maxLength={60}
            value={lutReference}
            disabled={supplyLocked}
            onChange={(e) => onLutReference(e.target.value)}
          />
        </label>
      )}
      {registrations.length > 1 && (
        <label className="block text-sm font-medium sm:col-span-2">
          Supplied from GSTIN
          <select
            className={fieldClass}
            value={registrationId}
            disabled={registrationLocked}
            onChange={(e) => onRegistration(e.target.value)}
          >
            {registrations.map((r) => (
              <option key={r.id ?? "primary"} value={r.id ?? ""}>
                {r.label}
                {r.id === null ? " — primary" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {prefixes.length > 1 && (
        <label className="block text-sm font-medium">
          Prefix
          <select className={fieldClass} value={prefixId} disabled={numberingLocked} onChange={(e) => onPrefix(e.target.value)}>
            <option value="">Default ({prefixes.find((p) => p.isDefault)?.value ?? prefixes[0]?.value})</option>
            {prefixes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.value}
              </option>
            ))}
          </select>
        </label>
      )}
      {suffixes.length > 0 && (
        <label className="block text-sm font-medium">
          Suffix
          <select className={fieldClass} value={suffixId} disabled={numberingLocked} onChange={(e) => onSuffix(e.target.value)}>
            <option value="">{defaultSuffix ? `Default (${defaultSuffix.value})` : "None"}</option>
            {defaultSuffix && <option value={SUFFIX_NONE}>None</option>}
            {suffixes
              .filter((s) => !s.isDefault)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.value}
                </option>
              ))}
          </select>
        </label>
      )}
    </div>
  );
}
