"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { GST_STATES, gstStateLabel } from "@/lib/billing/gst-states";
import type { ShipToDetails } from "@/lib/billing/types";

const fieldClass =
  "mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

const EMPTY: ShipToDetails = { name: "", address: "", phone: "", stateCode: "" };

/** Where the goods go, when that is not the billing address. */
export function ShipToFields({
  value,
  onChange,
  fallbackName,
}: {
  value: ShipToDetails | null;
  onChange: (next: ShipToDetails | null) => void;
  /** Filled in as the name when the box is first ticked. */
  fallbackName: string;
}) {
  const set = (patch: Partial<ShipToDetails>) => onChange({ ...(value ?? EMPTY), ...patch });
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={!!value}
          onCheckedChange={(c) => onChange(c === true ? { ...EMPTY, name: fallbackName } : null)}
        />
        Ship to a different address
      </label>
      {value && (
        <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">
            Ship to name
            <Input className="mt-1" maxLength={120} value={value.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label className="block text-sm font-medium">
            Phone
            <Input className="mt-1" maxLength={20} value={value.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} />
          </label>
          <label className="block text-sm font-medium sm:col-span-2">
            Address
            <Textarea
              className="mt-1"
              rows={2}
              maxLength={500}
              value={value.address ?? ""}
              onChange={(e) => set({ address: e.target.value })}
            />
          </label>
          <label className="block text-sm font-medium">
            State
            <select className={fieldClass} value={value.stateCode ?? ""} onChange={(e) => set({ stateCode: e.target.value })}>
              <option value="">Select a state</option>
              {GST_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {gstStateLabel(s.code)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
