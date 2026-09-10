"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronsDown, ChevronsUp } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  DEFAULT_TAX_RATE,
  TAX_RATE_GROUPS,
  taxBreakdown,
} from "@/lib/tax-rates";

interface TaxRateSelectProps {
  id: string;
  /** Id of the visible label — a <label for> cannot name a button trigger. */
  labelId: string;
  value: string;
  onChange: (value: string) => void;
}

/**
 * GST rate picker: the rate on the left, its CGST/SGST/IGST split on the right,
 * grouped into standard rates with the rarer ones behind "Show More".
 */
export default function TaxRateSelect({
  id,
  labelId,
  value,
  onChange,
}: TaxRateSelectProps) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const groups = expanded ? TAX_RATE_GROUPS : TAX_RATE_GROUPS.filter((g) => g.standard);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        role="combobox"
        aria-labelledby={labelId}
        aria-expanded={open}
        className="flex h-9 w-full items-center gap-2 rounded-md border bg-transparent px-3 py-1 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="font-display font-bold tabular-nums">{value}</span>
        <span className="flex-1 truncate text-right text-xs text-muted-foreground tabular-nums">
          ({taxBreakdown(Number(value))})
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </PopoverTrigger>

      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-64 p-0"
      >
        <div role="listbox" aria-label="Tax rate" className="max-h-72 overflow-y-auto py-1">
          {groups.map((group) => (
            <div key={group.label}>
              <p className="px-3 pt-2 pb-1 text-xs text-muted-foreground">
                {group.label}
              </p>
              {group.rates.map((rate) => {
                const rateValue = String(rate);
                const selected = rateValue === value;
                return (
                  <button
                    key={rateValue}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange(rateValue);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-accent ${
                      selected ? "bg-muted" : ""
                    }`}
                  >
                    <span className="font-display w-12 shrink-0 font-bold tabular-nums">
                      {rateValue}
                    </span>
                    <span className="flex-1 text-right text-xs text-muted-foreground tabular-nums">
                      ({taxBreakdown(rate)})
                    </span>
                    <Check
                      className={`h-4 w-4 shrink-0 text-primary ${
                        selected ? "" : "invisible"
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          ))}

          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="flex w-full items-center gap-1 px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            {expanded ? (
              <>
                Show Less <ChevronsUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Show More <ChevronsDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>

        <div className="border-t px-3 py-2 text-xs text-muted-foreground">
          Default: <span className="font-semibold">{DEFAULT_TAX_RATE}%</span>
        </div>
      </PopoverContent>
    </Popover>
  );
}
