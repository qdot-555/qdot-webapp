"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PersonResponsible } from "@/lib/company/statutory";
import { INDIAN_STATES } from "@/lib/location/india-states";

type PersonResponsibleFieldsProps = {
  value: PersonResponsible;
  onChange: (next: PersonResponsible) => void;
  disabled?: boolean;
  idPrefix: string;
};

/** TDS/TCS “person responsible” block (Form 24Q / 27EQ style). */
export function PersonResponsibleFields({
  value,
  onChange,
  disabled,
  idPrefix,
}: PersonResponsibleFieldsProps) {
  const set = <K extends keyof PersonResponsible>(key: K, v: PersonResponsible[K]) =>
    onChange({ ...value, [key]: v });

  return (
    <div className="rounded-md border bg-muted/20 p-4 space-y-4">
      <div>
        <h5 className="text-sm font-semibold">Person responsible</h5>
        <p className="text-xs text-muted-foreground">
          Authorised signatory for TDS/TCS returns (name, PAN, and contact as filed
          with the Income Tax department).
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id={`${idPrefix}-name`}
          label="Name"
          value={value.name}
          disabled={disabled}
          onChange={(v) => set("name", v)}
        />
        <Field
          id={`${idPrefix}-fathers`}
          label="Father's / Husband's name"
          value={value.fathersName}
          disabled={disabled}
          onChange={(v) => set("fathersName", v)}
        />
        <Field
          id={`${idPrefix}-desig`}
          label="Designation"
          value={value.designation}
          disabled={disabled}
          onChange={(v) => set("designation", v)}
        />
        <Field
          id={`${idPrefix}-pan`}
          label="PAN"
          value={value.pan}
          disabled={disabled}
          onChange={(v) => set("pan", v.toUpperCase())}
          maxLength={10}
        />
        <Field
          id={`${idPrefix}-flat`}
          label="Flat / Door / Block no."
          value={value.flatNo}
          disabled={disabled}
          onChange={(v) => set("flatNo", v)}
        />
        <Field
          id={`${idPrefix}-premises`}
          label="Name of premises / Building"
          value={value.premises}
          disabled={disabled}
          onChange={(v) => set("premises", v)}
        />
        <Field
          id={`${idPrefix}-street`}
          label="Road / Street / Lane"
          value={value.street}
          disabled={disabled}
          onChange={(v) => set("street", v)}
        />
        <Field
          id={`${idPrefix}-area`}
          label="Area / Locality"
          value={value.area}
          disabled={disabled}
          onChange={(v) => set("area", v)}
        />
        <Field
          id={`${idPrefix}-city`}
          label="Town / City / District"
          value={value.city}
          disabled={disabled}
          onChange={(v) => set("city", v)}
        />
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-state`}>State</Label>
          <Select
            value={value.state || "none"}
            disabled={disabled}
            onValueChange={(v) => set("state", v === "none" ? "" : v)}
          >
            <SelectTrigger id={`${idPrefix}-state`} className="w-full">
              <SelectValue placeholder="Select state" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Not set</SelectItem>
              {INDIAN_STATES.map((state) => (
                <SelectItem key={state} value={state}>
                  {state}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Field
          id={`${idPrefix}-pin`}
          label="PIN"
          value={value.pin}
          disabled={disabled}
          onChange={(v) => set("pin", v)}
          maxLength={6}
        />
        <Field
          id={`${idPrefix}-mobile`}
          label="Mobile"
          value={value.mobile}
          disabled={disabled}
          onChange={(v) => set("mobile", v)}
        />
        <Field
          id={`${idPrefix}-email`}
          label="Email"
          value={value.email}
          disabled={disabled}
          onChange={(v) => set("email", v)}
        />
        <Field
          id={`${idPrefix}-std`}
          label="STD code"
          value={value.stdCode}
          disabled={disabled}
          onChange={(v) => set("stdCode", v)}
        />
        <Field
          id={`${idPrefix}-phone`}
          label="Telephone"
          value={value.phone}
          disabled={disabled}
          onChange={(v) => set("phone", v)}
        />
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  disabled,
  maxLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  maxLength?: number;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        disabled={disabled}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
