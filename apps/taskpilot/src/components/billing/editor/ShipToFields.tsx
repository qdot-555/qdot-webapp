"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { gstStateOptions } from "@/lib/billing/gst-states";
import type { ShipToDetails } from "@/lib/billing/types";

// Ship-to state is optional, so it can be cleared again.
const STATE_OPTIONS = [{ value: "", label: "No state" }, ...gstStateOptions()];

const fieldClass =
  "mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

const EMPTY: ShipToDetails = { name: "", address: "", phone: "", stateCode: "" };

/**
 * Where the goods go, when that is not the billing address. `required`: the
 * goods have no other destination on the document (a challan to the business
 * itself), so the fields are always open.
 */
export function ShipToFields({
  value,
  onChange,
  fallbackName,
  required = false,
  checkboxLabel = "Ship to a different address",
}: {
  value: ShipToDetails | null;
  onChange: (next: ShipToDetails | null) => void;
  /** Filled in as the name when the box is first ticked. */
  fallbackName: string;
  required?: boolean;
  checkboxLabel?: string;
}) {
  const shown = value ?? (required ? { ...EMPTY, name: fallbackName } : null);
  const set = (patch: Partial<ShipToDetails>) => onChange({ ...(shown ?? EMPTY), ...patch });
  return (
    <div className="space-y-3">
      {required ? (
        <p className="text-sm font-medium">
          Deliver to <span className="font-normal text-muted-foreground">(where the goods are going)</span>
        </p>
      ) : (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={!!value}
            onCheckedChange={(c) => onChange(c === true ? { ...EMPTY, name: fallbackName } : null)}
          />
          {checkboxLabel}
        </label>
      )}
      {shown && (
        <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Ship to name
            <Input className="mt-1" maxLength={120} value={shown.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label className="block text-sm font-medium">
            Phone
            <Input className="mt-1" maxLength={20} value={shown.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} />
          </label>
          <label className="block text-sm font-medium sm:col-span-2">
            Address
            <Textarea
              className="mt-1"
              rows={2}
              maxLength={500}
              value={shown.address ?? ""}
              onChange={(e) => set({ address: e.target.value })}
            />
          </label>
          <label className="block text-sm font-medium">
            State
            <SearchableSelect
              className={fieldClass}
              value={shown.stateCode ?? ""}
              onValueChange={(stateCode) => set({ stateCode })}
              options={STATE_OPTIONS}
              placeholder="Select a state"
              searchPlaceholder="Type a state or GST code…"
            />
          </label>
        </div>
      )}
    </div>
  );
}
