"use client";

import { forwardRef, useCallback, useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const COUNTRY_PREFIX = "+91";

/** Strip to local digits (max 10 for India). */
function toLocalDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length > 10) {
    return digits.slice(2, 12);
  }
  if (digits.startsWith("0")) {
    return digits.slice(1, 11);
  }
  return digits.slice(0, 10);
}

/** Build E.164-style value stored in form state. */
export function formatPhoneWithCountryCode(localDigits: string): string {
  const digits = toLocalDigits(localDigits);
  if (!digits) return "";
  return `${COUNTRY_PREFIX}${digits}`;
}

/** Parse stored phone value into local digits for display. */
export function parsePhoneToLocalDigits(phone: string): string {
  if (!phone.trim()) return "";
  return toLocalDigits(phone);
}

export interface PhoneInputProps
  extends Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
}

export const PhoneInput = forwardRef<HTMLInputElement, PhoneInputProps>(
  function PhoneInput({ value, onChange, onBlur, className, disabled, id = "phone", ...props }, ref) {
    const [localDigits, setLocalDigits] = useState(() => parsePhoneToLocalDigits(value));

    useEffect(() => {
      setLocalDigits(parsePhoneToLocalDigits(value));
    }, [value]);

    const emitChange = useCallback(
      (digits: string) => {
        const syntheticEvent = {
          target: { name: "phone", value: formatPhoneWithCountryCode(digits) },
        } as React.ChangeEvent<HTMLInputElement>;
        onChange(syntheticEvent);
      },
      [onChange]
    );

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const digits = toLocalDigits(e.target.value);
      setLocalDigits(digits);
      emitChange(digits);
    };

    return (
      <div
        className={cn(
          "flex h-9 w-full overflow-hidden rounded-md border border-input bg-transparent shadow-xs transition-[color,box-shadow]",
          "focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]",
          disabled && "cursor-not-allowed opacity-50",
          className
        )}
      >
        <span
          className="inline-flex items-center border-r border-input bg-muted/60 px-3 text-sm font-medium text-muted-foreground select-none"
          aria-hidden
        >
          {COUNTRY_PREFIX}
        </span>
        <Input
          ref={ref}
          id={id}
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="98765 43210"
          value={localDigits}
          onChange={handleInputChange}
          onBlur={onBlur}
          disabled={disabled}
          className="border-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 rounded-none"
          aria-label="Phone number"
          {...props}
        />
      </div>
    );
  }
);
