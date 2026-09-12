"use client";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { YesNo } from "@/lib/company/statutory";

type YesNoFieldProps = {
  id: string;
  label: string;
  value: YesNo;
  onChange: (value: YesNo) => void;
  disabled?: boolean;
  className?: string;
};

/** Tally-style Yes/No selector used across company statutory forms. */
export function YesNoField({
  id,
  label,
  value,
  onChange,
  disabled,
  className,
}: YesNoFieldProps) {
  return (
    <div className={className ?? "space-y-2"}>
      {label ? <Label htmlFor={id}>{label}</Label> : null}
      <Select
        value={value}
        onValueChange={(next) => onChange(next as YesNo)}
        disabled={disabled}
      >
        <SelectTrigger id={id} className="w-full max-w-xs" aria-label={label || id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="true">Yes</SelectItem>
          <SelectItem value="false">No</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
