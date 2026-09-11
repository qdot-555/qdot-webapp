"use client";

import { useCallback, useState } from "react";
import { Check, ChevronsUpDown, MapPin } from "lucide-react";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { COUNTRY_OPTIONS, DEFAULT_COUNTRY, isIndia } from "@/lib/location/countries";
import { INDIAN_STATES } from "@/lib/location/india-states";
import { usePincodeAutofill } from "@/lib/location/use-pincode-autofill";
import { cn } from "@/lib/utils";

export interface LocationFieldValues {
  country: string;
  state: string;
  city: string;
}

export interface LocationFieldErrors {
  country?: string;
  state?: string;
  city?: string;
  pinCode?: string;
}

export interface LocationFieldTouched {
  country?: boolean;
  state?: boolean;
  city?: boolean;
  pinCode?: boolean;
}

interface LocationFieldsProps {
  values: LocationFieldValues;
  onChange: (field: keyof LocationFieldValues | "pinCode", value: string) => void;
  onBlur?: (field: keyof LocationFieldValues | "pinCode") => void;
  errors?: LocationFieldErrors;
  touched?: LocationFieldTouched;
  disabled?: boolean;
  /** PIN field (India lookup + validation) */
  pinCode?: string;
  pinCodeRequired?: boolean;
  onPinCodeLookup?: (result: { city: string; state: string }) => void;
  onPinLookupError?: () => void;
  className?: string;
}

function CountryCombobox({
  value,
  onChange,
  onBlur,
  disabled,
  id,
  invalid,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  id: string;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const display =
    COUNTRY_OPTIONS.find((c) => c.value === value)?.label ?? value;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-invalid={invalid}
          disabled={disabled}
          className={cn(
            "h-9 w-full justify-between font-normal",
            !value && "text-muted-foreground"
          )}
          onBlur={onBlur}
        >
          {display || "Select country"}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search country..." />
          <CommandList>
            <CommandEmpty>No country found.</CommandEmpty>
            <CommandGroup>
              {COUNTRY_OPTIONS.map((country) => (
                <CommandItem
                  key={country.value}
                  value={country.label}
                  onSelect={() => {
                    onChange(country.value);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      "mr-2 h-4 w-4",
                      value === country.value ? "opacity-100" : "opacity-0"
                    )}
                  />
                  {country.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function LocationFields({
  values,
  onChange,
  onBlur,
  errors = {},
  touched = {},
  disabled = false,
  pinCode = "",
  pinCodeRequired = false,
  onPinCodeLookup,
  onPinLookupError,
  className,
}: LocationFieldsProps) {
  const country = values.country || DEFAULT_COUNTRY;
  const india = isIndia(country);

  const handlePinApply = useCallback(
    (result: { city: string; state: string }) => {
      onPinCodeLookup?.(result);
      if (!values.state && result.state) {
        requestAnimationFrame(() => {
          document.getElementById("state")?.focus();
        });
      }
    },
    [onPinCodeLookup, values.state]
  );

  const { isLookingUp, lastFilledPin } = usePincodeAutofill({
    pinCode,
    country,
    enabled: india && Boolean(onPinCodeLookup),
    onApply: handlePinApply,
    onError: onPinLookupError,
  });

  return (
    <div className={cn("grid grid-cols-1 gap-4 sm:grid-cols-2", className)}>
      <FormField
        id="country"
        label="Country"
        error={errors.country}
        touched={touched.country}
        disabled={disabled}
      >
        <CountryCombobox
          id="country"
          value={country}
          onChange={(v) => onChange("country", v)}
          onBlur={() => onBlur?.("country")}
          disabled={disabled}
          invalid={Boolean(errors.country && touched.country)}
        />
      </FormField>

      {pinCode !== undefined && (
        <FormField
          id="pinCode"
          label="Pin code"
          required={pinCodeRequired}
          error={errors.pinCode}
          touched={touched.pinCode}
          showSuccess={pinCodeRequired}
          disabled={disabled}
          hint={
            india
              ? "6-digit PIN — city and state fill automatically when found"
              : "Postal or ZIP code"
          }
        >
          <div className="space-y-2">
            <div className="relative">
              <Input
                name="pinCode"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="e.g. 560016"
                value={pinCode}
                onChange={(e) =>
                  onChange(
                    "pinCode",
                    e.target.value.replace(/\D/g, "").slice(0, 6)
                  )
                }
                onBlur={() => onBlur?.("pinCode")}
                autoComplete="postal-code"
                disabled={disabled}
              />
              {isLookingUp && (
                <LoadingSpinner size="sm" className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
              )}
            </div>
            {lastFilledPin && india && (
              <Badge
                variant="secondary"
                className="gap-1 font-normal text-green-800 dark:text-green-300 bg-green-500/10 border-green-500/20"
              >
                <MapPin className="h-3 w-3" aria-hidden />
                Filled from PIN {lastFilledPin}
              </Badge>
            )}
          </div>
        </FormField>
      )}

      {india ? (
        <FormField
          id="state"
          label="State / UT"
          error={errors.state}
          touched={touched.state}
          disabled={disabled}
          hint="Select your state or union territory"
        >
          <Select
            value={values.state || undefined}
            onValueChange={(v) => onChange("state", v)}
            disabled={disabled}
          >
            <SelectTrigger
              id="state"
              className="w-full"
              aria-invalid={errors.state && touched.state ? true : undefined}
              onBlur={() => onBlur?.("state")}
            >
              <SelectValue placeholder="Select state" />
            </SelectTrigger>
            <SelectContent>
              {INDIAN_STATES.map((state) => (
                <SelectItem key={state} value={state}>
                  {state}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      ) : (
        <FormField
          id="state"
          label="State / province"
          error={errors.state}
          touched={touched.state}
          disabled={disabled}
        >
          <Input
            name="state"
            type="text"
            placeholder="California"
            value={values.state}
            onChange={(e) => onChange("state", e.target.value)}
            onBlur={() => onBlur?.("state")}
            autoComplete="address-level1"
            disabled={disabled}
          />
        </FormField>
      )}

      <FormField
        id="city"
        label="City"
        error={errors.city}
        touched={touched.city}
        disabled={disabled}
        hint={
          india
            ? "District or city (auto-filled from PIN when available)"
            : "Letters only; no numbers or symbols"
        }
      >
        <Input
          name="city"
          type="text"
          placeholder={india ? "Bengaluru" : "San Francisco"}
          value={values.city}
          onChange={(e) => onChange("city", e.target.value)}
          onBlur={() => onBlur?.("city")}
          autoComplete="address-level2"
          disabled={disabled}
          aria-invalid={errors.city && touched.city ? true : undefined}
        />
      </FormField>
    </div>
  );
}
