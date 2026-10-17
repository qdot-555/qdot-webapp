"use client";

import { cn } from "@/lib/utils";
import { PAYMENT_MODES } from "@/lib/billing/types";

/** The payment types as a row of chips, the way a counter clerk picks one. */
export function PaymentModeChips({
  value,
  onChange,
}: {
  value: string;
  onChange: (mode: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Payment type" className="flex flex-wrap gap-1.5">
      {PAYMENT_MODES.map((m) => (
        <button
          key={m.value}
          type="button"
          role="radio"
          aria-checked={value === m.value}
          onClick={() => onChange(m.value)}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
            value === m.value
              ? "border-primary bg-primary/10 text-primary"
              : "bg-background text-muted-foreground hover:text-foreground"
          )}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
