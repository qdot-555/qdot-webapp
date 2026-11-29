"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { CHALLAN_TYPES, CHALLAN_TYPE_INFO, type ChallanType } from "@/lib/billing/challan";

const fieldClass =
  "mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60";

/**
 * Why the goods move under a delivery challan, and whether they come back.
 * The purpose is fixed once the challan is issued: GSTR-1 counts it by it.
 */
export function ChallanFields({
  challanType,
  onChallanType,
  typeLocked,
  returnable,
  onReturnable,
  returnBy,
  onReturnBy,
  issueDate,
}: {
  challanType: ChallanType | "";
  onChallanType: (type: ChallanType) => void;
  typeLocked: boolean;
  returnable: boolean;
  onReturnable: (returnable: boolean) => void;
  returnBy: string;
  onReturnBy: (date: string) => void;
  issueDate: string;
}) {
  const info = challanType ? CHALLAN_TYPE_INFO[challanType] : null;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm font-medium sm:col-span-2">
        Purpose
        <SearchableSelect
          className={fieldClass}
          value={challanType}
          disabled={typeLocked}
          onValueChange={(v) => onChallanType(v as ChallanType)}
          options={CHALLAN_TYPES.map((t) => ({ value: t, label: CHALLAN_TYPE_INFO[t].label }))}
          placeholder="Why are the goods moving?"
          searchPlaceholder="Job work, approval, exhibition…"
        />
        {info && (
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            {info.hint} E-way bill: document type Delivery Challan, sub-type {info.ewayBillSubType}.
          </span>
        )}
        {typeLocked && (
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            Fixed once issued: GSTR-1 counts the challan by its purpose.
          </span>
        )}
      </label>
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <Checkbox checked={returnable} onCheckedChange={(c) => onReturnable(c === true)} />
        Returnable: the goods are expected back
      </label>
      {returnable && (
        <label className="block text-sm font-medium">
          Return by <span className="font-normal text-muted-foreground">(optional)</span>
          <Input
            type="date"
            className="mt-1"
            value={returnBy}
            min={issueDate || undefined}
            onChange={(e) => onReturnBy(e.target.value)}
          />
        </label>
      )}
    </div>
  );
}
