"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** A value (email, phone, code…) with a one-click copy button next to it. */
export function CopyValue({
  value,
  label,
  className,
  href,
  display,
}: {
  value: string;
  /** Shown instead of `value` (e.g. a grouped organization code); `value` is what is copied. */
  display?: string;
  /** What is copied, for the toast and the button's accessible name ("Email"). */
  label?: string;
  className?: string;
  /** Optional link for the value itself (mailto:, tel:, https:). */
  href?: string;
}) {
  const [copied, setCopied] = useState(false);

  const copy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`${label ?? "Value"} copied`);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy. Select the text and copy it instead.");
    }
  };

  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      {href ? (
        <a href={href} className="truncate font-medium text-foreground hover:underline" target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer">
          {display ?? value}
        </a>
      ) : (
        <span className="truncate font-medium text-foreground select-all">{display ?? value}</span>
      )}
      <button
        type="button"
        onClick={copy}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Copy ${label?.toLowerCase() ?? "value"}`}
        title={`Copy ${label?.toLowerCase() ?? "value"}`}
      >
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}
