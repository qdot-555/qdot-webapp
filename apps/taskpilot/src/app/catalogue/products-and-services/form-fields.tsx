"use client";

/** Small presentational pieces shared by the item form's sections. */

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** Leading red asterisk, so the required marker reads before the field name. */
export function RequiredLabel({
  htmlFor,
  id,
  children,
}: {
  htmlFor: string;
  id?: string;
  children: string;
}) {
  return (
    <Label htmlFor={htmlFor} id={id} className="gap-0.5">
      <span className="text-destructive">*</span>
      {children}
    </Label>
  );
}

/** Grey heading that separates the form's field groups. */
export function SectionHeading({
  children,
  hint,
}: {
  children: string;
  hint?: string;
}) {
  return (
    <h3 className="font-display flex items-baseline gap-2 px-1 text-sm font-bold">
      {children}
      {hint && (
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {hint}
        </span>
      )}
    </h3>
  );
}

/** The tax-inclusive/exclusive selector welded to the right of a price input. */
export function TaxModeSelect({
  value,
  onChange,
  label,
}: {
  value: "with" | "without";
  onChange: (v: "with" | "without") => void;
  label: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as "with" | "without")}>
      <SelectTrigger
        aria-label={label}
        className="w-32 shrink-0 rounded-l-none border-0 border-l bg-muted/60 text-muted-foreground shadow-none focus-visible:ring-0"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="without">without Tax</SelectItem>
        <SelectItem value="with">with Tax</SelectItem>
      </SelectContent>
    </Select>
  );
}

/**
 * On/off switch. Hand-rolled because `@radix-ui/react-switch` is not a
 * dependency of this project and the toggle is only used by this form.
 */
export function ToggleSwitch({
  id,
  checked,
  onChange,
}: {
  id: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
        checked ? "bg-emerald-500" : "bg-muted-foreground/40"
      }`}
    >
      <span
        className={`h-5 w-5 rounded-full bg-background shadow transition-transform ${
          checked ? "translate-x-[1.375rem]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}
