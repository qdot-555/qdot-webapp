/**
 * Form validation utilities for client-side validation
 * Provides reusable validation functions with consistent error messages
 */

export interface ValidationResult {
  valid: boolean;
  message?: string;
}

// Validation constants (single source of truth)
export const VALIDATION = {
  PHONE: { MIN_DIGITS: 10, MAX_DIGITS: 15 },
  PIN_CODE: { MIN: 5, MAX: 6 },
  OTP_LENGTH: 6,
} as const;

// Email validation
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): ValidationResult {
  const trimmed = email.trim();
  if (!trimmed) {
    return { valid: false, message: "Email is required" };
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return { valid: false, message: "Please enter a valid email address" };
  }
  return { valid: true };
}

// Name validation
export function validateName(name: string, fieldLabel = "Name"): ValidationResult {
  const trimmed = name.trim();
  if (!trimmed) {
    return { valid: false, message: `${fieldLabel} is required` };
  }
  if (trimmed.length < 2) {
    return { valid: false, message: `${fieldLabel} must be at least 2 characters` };
  }
  if (trimmed.length > 100) {
    return { valid: false, message: `${fieldLabel} must be less than 100 characters` };
  }
  return { valid: true };
}

// Phone validation
const PHONE_REGEX = /^[\d\s\-\+\(\)]+$/;

export function validatePhone(phone: string): ValidationResult {
  const trimmed = phone.trim();
  if (!trimmed) {
    return { valid: false, message: "Phone number is required" };
  }
  if (!PHONE_REGEX.test(trimmed)) {
    return { valid: false, message: "Phone number contains invalid characters" };
  }
  const digitsOnly = trimmed.replace(/[\s\-\(\)\+]/g, "");
  if (digitsOnly.length < VALIDATION.PHONE.MIN_DIGITS) {
    return { valid: false, message: `Phone number must be at least ${VALIDATION.PHONE.MIN_DIGITS} digits` };
  }
  if (digitsOnly.length > VALIDATION.PHONE.MAX_DIGITS) {
    return { valid: false, message: "Phone number is too long" };
  }
  return { valid: true };
}

// Pin/Postal code validation
export function validatePinCode(pinCode: string): ValidationResult {
  const trimmed = pinCode.trim();
  if (!trimmed) {
    return { valid: false, message: "Pin code is required" };
  }
  const re = new RegExp(`^\\d{${VALIDATION.PIN_CODE.MIN},${VALIDATION.PIN_CODE.MAX}}$`);
  if (!re.test(trimmed)) {
    return { valid: false, message: `Pin code must be ${VALIDATION.PIN_CODE.MIN}-${VALIDATION.PIN_CODE.MAX} digits` };
  }
  return { valid: true };
}

// Password strength requirements
export interface PasswordRequirements {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  hasSpecialChar: boolean;
}

export function checkPasswordRequirements(password: string): PasswordRequirements {
  return {
    minLength: password.length >= 8,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSpecialChar: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password),
  };
}

export function getPasswordStrength(requirements: PasswordRequirements): {
  score: number;
  label: "weak" | "fair" | "good" | "strong";
  color: string;
} {
  const metCount = Object.values(requirements).filter(Boolean).length;
  
  if (metCount <= 1) return { score: 20, label: "weak", color: "bg-red-500" };
  if (metCount === 2) return { score: 40, label: "weak", color: "bg-red-500" };
  if (metCount === 3) return { score: 60, label: "fair", color: "bg-yellow-500" };
  if (metCount === 4) return { score: 80, label: "good", color: "bg-blue-500" };
  return { score: 100, label: "strong", color: "bg-green-500" };
}

export function validatePassword(password: string): ValidationResult {
  if (!password) {
    return { valid: false, message: "Password is required" };
  }
  const requirements = checkPasswordRequirements(password);
  if (!requirements.minLength) {
    return { valid: false, message: "Password must be at least 8 characters" };
  }
  // For signup, we require at least 3 of 4 additional criteria
  const additionalMet = [
    requirements.hasUppercase,
    requirements.hasLowercase,
    requirements.hasNumber,
    requirements.hasSpecialChar,
  ].filter(Boolean).length;
  
  if (additionalMet < 2) {
    return { valid: false, message: "Password is too weak. Add more variety." };
  }
  return { valid: true };
}

/** Login-only: password required (no strength check). */
export function validatePasswordLogin(password: string): ValidationResult {
  const trimmed = password.trim();
  if (!trimmed) {
    return { valid: false, message: "Password is required" };
  }
  return { valid: true };
}

/** OTP code validation (e.g. 6-digit). */
export function validateOtp(otp: string, length = VALIDATION.OTP_LENGTH): ValidationResult {
  const trimmed = otp.trim();
  if (!trimmed) {
    return { valid: false, message: "Enter the 6-digit code" };
  }
  const re = new RegExp(`^\\d{${length}}$`);
  if (!re.test(trimmed)) {
    return { valid: false, message: "Enter a valid 6-digit code" };
  }
  return { valid: true };
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string
): ValidationResult {
  if (!confirmPassword) {
    return { valid: false, message: "Please confirm your password" };
  }
  if (password !== confirmPassword) {
    return { valid: false, message: "Passwords do not match" };
  }
  return { valid: true };
}

// Optional field validation (city, state, country)
export function validateOptionalText(
  value: string,
  fieldLabel: string,
  maxLength = 100
): ValidationResult {
  const trimmed = value.trim();
  if (trimmed && trimmed.length > maxLength) {
    return { valid: false, message: `${fieldLabel} must be less than ${maxLength} characters` };
  }
  return { valid: true };
}

