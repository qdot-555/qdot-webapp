"use client";

import { useEffect, useRef, useState } from "react";
import { isIndia } from "@/lib/location/countries";
import { lookupIndianPinCode } from "@/lib/location/pincode";

interface UsePincodeAutofillOptions {
  pinCode: string;
  country: string;
  enabled?: boolean;
  onApply: (result: { city: string; state: string }) => void;
  onError?: () => void;
}

export function usePincodeAutofill({
  pinCode,
  country,
  enabled = true,
  onApply,
  onError,
}: UsePincodeAutofillOptions) {
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lastFilledPin, setLastFilledPin] = useState<string | null>(null);
  const onApplyRef = useRef(onApply);
  const onErrorRef = useRef(onError);
  const lastFilledRef = useRef<string | null>(null);

  useEffect(() => {
    onApplyRef.current = onApply;
    onErrorRef.current = onError;
  }, [onApply, onError]);

  // Forget the filled PIN when lookup stops applying (disabled, not India, or
  // the PIN was cut short); checked whenever the inputs change.
  const [checkedFor, setCheckedFor] = useState({ pinCode, country, enabled });
  if (
    checkedFor.pinCode !== pinCode ||
    checkedFor.country !== country ||
    checkedFor.enabled !== enabled
  ) {
    setCheckedFor({ pinCode, country, enabled });
    if (!enabled || !isIndia(country) || pinCode.trim().length < 6) {
      setLastFilledPin(null);
    }
  }

  useEffect(() => {
    if (!enabled || !isIndia(country)) {
      lastFilledRef.current = null;
      return;
    }

    const trimmed = pinCode.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      if (trimmed.length < 6) {
        lastFilledRef.current = null;
      }
      return;
    }

    if (trimmed === lastFilledRef.current) return;

    const timer = window.setTimeout(async () => {
      setIsLookingUp(true);
      try {
        const result = await lookupIndianPinCode(trimmed);
        if (result) {
          onApplyRef.current(result);
          lastFilledRef.current = trimmed;
          setLastFilledPin(trimmed);
        } else {
          onErrorRef.current?.();
        }
      } catch {
        onErrorRef.current?.();
      } finally {
        setIsLookingUp(false);
      }
    }, 400);

    return () => window.clearTimeout(timer);
  }, [pinCode, country, enabled]);

  return { isLookingUp, lastFilledPin };
}
