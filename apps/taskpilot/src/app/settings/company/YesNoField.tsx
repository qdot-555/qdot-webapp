"use client";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { YesNo } from "@/lib/company/statutory";
import { cn } from "@/lib/utils";

type YesNoFieldProps = {
  id: string;
  label: string;
  value: YesNo;
  onChange: (value: YesNo) => void;
  disabled?: boolean;
  className?: string;
};

/** Boolean Yes/No control (switch) for company feature and statutory forms. */
export function YesNoField({
  id,
  label,
  value,
  onChange,
  disabled,
  className,
}: YesNoFieldProps) {
  const checked = value === "true";

  return (
    <div
      className={cn(
        label
          ? "flex items-center justify-between gap-3"
          : "inline-flex items-center",
        className
      )}
    >
      {label ? (
        <Label htmlFor={id} className="text-sm font-normal leading-snug">
          {label}
        </Label>
      ) : null}
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next: boolean) => onChange(next ? "true" : "false")}
        aria-label={label || id}
      />
    </div>
  );
}
