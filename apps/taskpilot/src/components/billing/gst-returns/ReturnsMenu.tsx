"use client";

import { cn } from "@/lib/utils";

export type ReturnTab = "gstr1" | "gstr3b" | "gstr7" | "hsn";

export const RETURN_TABS: Array<{ key: ReturnTab; label: string; hint: string }> = [
  { key: "gstr1", label: "GSTR-1", hint: "Sales, monthly or quarterly" },
  { key: "gstr3b", label: "GSTR-3B", hint: "Summary and tax, monthly or quarterly" },
  { key: "gstr7", label: "GSTR-7", hint: "TDS deducted, monthly" },
  { key: "hsn", label: "Sale summary by HSN", hint: "HSN-wise, for table 12" },
];

export const isReturnTab = (v: string | null): v is ReturnTab => RETURN_TABS.some((t) => t.key === v);

/** The returns, as Swipe's Reports → Taxes lists them: down the side, or across the top on a phone. */
export function ReturnsMenu({ value, onChange }: { value: ReturnTab; onChange: (t: ReturnTab) => void }) {
  return (
    <nav aria-label="GST returns" className="lg:sticky lg:top-4 lg:self-start">
      <p className="mb-2 hidden px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground lg:block">
        Taxes
      </p>
      <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        {RETURN_TABS.map((t) => (
          <li key={t.key} className="shrink-0">
            <button
              type="button"
              aria-current={value === t.key ? "page" : undefined}
              onClick={() => onChange(t.key)}
              className={cn(
                "w-full rounded-lg px-3 py-2 text-left text-sm",
                value === t.key
                  ? "bg-primary/10 font-semibold text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {t.label}
              <span className="hidden text-xs font-normal text-muted-foreground lg:block">{t.hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={cn("mt-2 text-2xl font-bold tabular-nums tracking-tight", tone)}>{value}</div>
      <p className="mt-1 truncate text-xs text-muted-foreground" title={sub}>
        {sub}
      </p>
    </div>
  );
}
