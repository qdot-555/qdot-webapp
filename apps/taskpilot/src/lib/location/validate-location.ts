import { isIndia, isKnownCountry } from "@/lib/location/countries";
import { isIndianState, normalizeIndianState } from "@/lib/location/india-states";
import type { ValidationResult } from "@/lib/validations/form-validation";

const LOCATION_NAME_RE = /^[a-zA-Z][a-zA-Z\s.'()-]*$/;

export function validateLocationName(
  value: string,
  fieldLabel: string,
  maxLength = 100
): ValidationResult {
  const trimmed = value.trim();
  if (!trimmed) return { valid: true };

  if (trimmed.length > maxLength) {
    return {
      valid: false,
      message: `${fieldLabel} must be less than ${maxLength} characters`,
    };
  }

  if (!LOCATION_NAME_RE.test(trimmed)) {
    return {
      valid: false,
      message: `${fieldLabel} can only contain letters, spaces, and . ' ( ) -`,
    };
  }

  return { valid: true };
}

export function validateCountry(value: string): ValidationResult {
  const trimmed = value.trim();
  if (!trimmed) return { valid: true };
  if (!isKnownCountry(trimmed)) {
    return { valid: false, message: "Please select a country from the list" };
  }
  return { valid: true };
}

export function validateState(value: string, country: string): ValidationResult {
  const trimmed = value.trim();
  if (!trimmed) return { valid: true };

  if (isIndia(country)) {
    const normalized = normalizeIndianState(trimmed);
    if (!normalized && !isIndianState(trimmed)) {
      return { valid: false, message: "Please select a state or union territory" };
    }
    return { valid: true };
  }

  return validateLocationName(trimmed, "State");
}

export function validateCity(value: string, country: string): ValidationResult {
  const trimmed = value.trim();
  if (!trimmed) return { valid: true };
  return validateLocationName(trimmed, "City");
}
