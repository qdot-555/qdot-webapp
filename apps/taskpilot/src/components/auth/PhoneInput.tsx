"use client";

import { forwardRef, useCallback, useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const COUNTRY_PREFIX = "+91";
const COUNTRY_DIGITS = "91";

/** Strip to local digits from the national input field (max 10 for India). */
function toLocalDigits(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  // Pasted full country-coded number (e.g. 919876543210) — not a partial local entry.
  if (digits.startsWith(COUNTRY_DIGITS) && digits.length > 10) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

/** Build E.164-style value stored in form state. */
export function formatPhoneWithCountryCode(localDigits: string): string {
  const digits = toLocalDigits(localDigits);
  if (!digits) return "";
  return `${COUNTRY_PREFIX}${digits}`;
}

/**
 * Parse stored form value (+91…) into local digits for display.
 * Always strips the known country prefix so partial numbers like "+919"
 * round-trip to "9", not "919".
 */
export function parsePhoneToLocalDigits(phone: string): string {
  const trimmed = phone.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith(COUNTRY_PREFIX)) {
    return trimmed.slice(COUNTRY_PREFIX.length).replace(/\D/g, "").slice(0, 10);
  }
  return toLocalDigits(trimmed);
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
      const parsed = parsePhoneToLocalDigits(value);
      // #region agent log
      fetch('http://127.0.0.1:7745/ingest/0ae8bd37-a3f7-4d97-9023-aef965791971',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'180b57'},body:JSON.stringify({sessionId:'180b57',runId:'post-fix',hypothesisId:'A,B',location:'PhoneInput.tsx:useEffect',message:'sync value→localDigits',data:{value,parsed,valueDigits:value.replace(/\D/g,''),valueDigitsLen:value.replace(/\D/g,'').length},timestamp:Date.now()})}).catch(()=>{});
      // #endregion
      setLocalDigits(parsed);
    }, [value]);

    const emitChange = useCallback(
      (digits: string) => {
        const formatted = formatPhoneWithCountryCode(digits);
        // #region agent log
        fetch('http://127.0.0.1:7745/ingest/0ae8bd37-a3f7-4d97-9023-aef965791971',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'180b57'},body:JSON.stringify({sessionId:'180b57',runId:'post-fix',hypothesisId:'A,C',location:'PhoneInput.tsx:emitChange',message:'emit formatted phone',data:{digits,formatted,digitsStart91:digits.startsWith('91')},timestamp:Date.now()})}).catch(()=>{});
        // #endregion
        const syntheticEvent = {
          target: { name: "phone", value: formatted },
        } as React.ChangeEvent<HTMLInputElement>;
        onChange(syntheticEvent);
      },
      [onChange]
    );

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      const digits = toLocalDigits(raw);
      // #region agent log
      fetch('http://127.0.0.1:7745/ingest/0ae8bd37-a3f7-4d97-9023-aef965791971',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'180b57'},body:JSON.stringify({sessionId:'180b57',runId:'post-fix',hypothesisId:'A,B,D',location:'PhoneInput.tsx:handleInputChange',message:'raw input→local digits',data:{raw,digits,prevLocal:localDigits},timestamp:Date.now()})}).catch(()=>{});
      // #endregion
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
