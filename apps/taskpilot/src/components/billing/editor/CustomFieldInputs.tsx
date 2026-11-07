"use client";

import { MAX_CUSTOM_VALUE_LENGTH, type CustomFieldDefinition } from "@/lib/billing/custom-fields";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn } from "@/lib/utils";

const fieldClass =
  "h-9 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/** The custom fields of one placement that are switched on. */
export function activeFields(defs: CustomFieldDefinition[] | undefined, placement: CustomFieldDefinition["placement"]) {
  return (defs ?? []).filter((d) => d.enabled && d.placement === placement);
}

/** The default value of each document custom field that is switched on. */
export function documentFieldDefaults(defs: CustomFieldDefinition[] | undefined): Record<string, string> {
  return Object.fromEntries(activeFields(defs, "document").filter((d) => d.defaultValue).map((d) => [d.id, d.defaultValue]));
}

function FieldInput({
  def,
  value,
  onChange,
  compact,
}: {
  def: CustomFieldDefinition;
  value: string;
  onChange: (v: string) => void;
  compact?: boolean;
}) {
  const cls = cn(fieldClass, "mt-1", compact && "h-8 text-xs");
  if (def.type === "dropdown") {
    // An issued document keeps a choice removed from settings since; it is still valid here.
    const choices = !value || def.options.includes(value) ? def.options : [value, ...def.options];
    return (
      <SearchableSelect
        className={cls}
        value={value}
        onValueChange={onChange}
        aria-label={def.label}
        options={[{ value: "", label: "—" }, ...choices.map((o) => ({ value: o, label: o }))]}
      />
    );
  }
  return (
    <input
      className={cls}
      type={def.type === "date" ? "date" : "text"}
      inputMode={def.type === "number" ? "decimal" : undefined}
      maxLength={MAX_CUSTOM_VALUE_LENGTH}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Inputs for a set of custom fields, labelled as the settings name them. */
export function CustomFieldInputs({
  defs,
  values,
  onChange,
  compact,
  className,
}: {
  defs: CustomFieldDefinition[];
  values: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
  compact?: boolean;
  className?: string;
}) {
  if (defs.length === 0) return null;
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2", className)}>
      {defs.map((def) => (
        <label key={def.id} className={cn("block font-medium", compact ? "text-xs" : "text-sm")}>
          {def.label}
          {def.requiredBeforeIssue && <span className="text-destructive"> *</span>}
          <FieldInput
            def={def}
            value={values[def.id] ?? ""}
            onChange={(v) => onChange({ ...values, [def.id]: v })}
            compact={compact}
          />
        </label>
      ))}
    </div>
  );
}
