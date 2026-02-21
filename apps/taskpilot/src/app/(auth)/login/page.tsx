"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useCallback, useEffect, type FormEvent, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { FcGoogle } from "react-icons/fc";
import { BsMicrosoft } from "react-icons/bs";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/password-input";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { useFormValidation, type FieldConfig } from "@/lib/hooks/useFormValidation";
import type { ValidationResult } from "@/lib/validations/form-validation";
import AuthLoadingOverlay, { type AuthLoadingStep } from "@/components/auth/AuthLoadingOverlay";

type LoginTab = "email" | "mobile";
type MobileLoginMode = "password" | "otp";

interface LoginFormData extends Record<string, unknown> {
  email: string;
  phone: string;
  password: string;
  otp: string;
}

const initialFormData: LoginFormData = {
  email: "",
  phone: "",
  password: "",
  otp: "",
};

/** Normalize phone to E.164 format for Supabase (e.g. +919876543210) */
function normalizePhoneForE164(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length === 12) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  if (!phone.startsWith("+")) return `+${digits}`;
  return `+${digits}`;
}

/**
 * Validates email format
 */
function validateEmail(input: string): ValidationResult {
  const trimmed = input.trim();
  if (!trimmed) return { valid: false, message: "Email address is required" };
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(trimmed)) {
    return { valid: false, message: "Please enter a valid email address" };
  }
  return { valid: true };
}

/**
 * Validates phone number format
 */
function validatePhone(input: string): ValidationResult {
  const trimmed = input.trim();
  if (!trimmed) return { valid: false, message: "Phone number is required" };
  const digitsOnly = trimmed.replace(/[\s\-\(\)\+]/g, "");
  if (digitsOnly.length < 7 || !/^\d+$/.test(digitsOnly)) {
    return { valid: false, message: "Please enter a valid phone number (min. 7 digits)" };
  }
  return { valid: true };
}

/**
 * Validates that password is provided (login doesn't need strength check)
 */
function validatePassword(input: string): ValidationResult {
  const trimmed = input.trim();
  if (!trimmed) return { valid: false, message: "Password is required" };
  return { valid: true };
}

// Form validators configuration for email tab
const emailValidators: Partial<Record<keyof LoginFormData, FieldConfig>> = {
  email: { validator: (v) => validateEmail(v as string) },
  password: { validator: (v) => validatePassword(v as string) },
};

// Form validators configuration for mobile tab (password mode)
const mobilePasswordValidators: Partial<Record<keyof LoginFormData, FieldConfig>> = {
  phone: { validator: (v) => validatePhone(v as string) },
  password: { validator: (v) => validatePassword(v as string) },
};

// Form validators for mobile tab (OTP mode - phone only for step 1)
const mobileOtpPhoneValidators: Partial<Record<keyof LoginFormData, FieldConfig>> = {
  phone: { validator: (v) => validatePhone(v as string) },
};

// OTP format: 6 digits
function validateOtp(input: string): ValidationResult {
  const trimmed = input.trim();
  if (!trimmed) return { valid: false, message: "Enter the 6-digit code" };
  if (!/^\d{6}$/.test(trimmed)) {
    return { valid: false, message: "Enter a valid 6-digit code" };
  }
  return { valid: true };
}

const mobileOtpCodeValidators: Partial<Record<keyof LoginFormData, FieldConfig>> = {
  otp: { validator: (v) => validateOtp(v as string) },
};

// Error types for specific error handling
type AuthErrorType =
  | "not_registered"      // Email/phone not found in database
  | "invalid_password"    // Account exists but wrong password
  | "email_not_confirmed" // Email needs verification
  | "network_error"       // Network/server issues
  | "generic_error"       // Catch-all for other errors
  | null;

interface AuthError {
  type: AuthErrorType;
  message: string;
  field?: "email" | "phone" | "password" | "otp"; // Which field the error relates to
}

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<LoginTab>("email");
  const [mobileLoginMode, setMobileLoginMode] = useState<MobileLoginMode>("otp");
  const [otpStep, setOtpStep] = useState<"phone" | "otp">("phone");
  const [isLoading, setIsLoading] = useState(false);
  const [isOAuthLoading, setIsOAuthLoading] = useState<"google" | "microsoft" | null>(null);
  const [authError, setAuthError] = useState<AuthError | null>(null);
  const [isAuthSuccess, setIsAuthSuccess] = useState(false);
  const [authLoadingStep, setAuthLoadingStep] = useState<AuthLoadingStep>("authenticating");

  // Check for special messages from signup flow
  const message = searchParams.get("message");
  const errorParam = searchParams.get("error");
  const redirectUrl = searchParams.get("redirect");
  const invitationPending = searchParams.get("invitation") === "pending";
  const showCheckEmailMessage = message === "check-email";

  // Check if this is an invitation-related login
  const isInvitationLogin = invitationPending || (redirectUrl?.includes("/invite/") ?? false);

  // Form validation hook - validators change based on active tab and mode
  const getMobileValidators = () => {
    if (mobileLoginMode === "otp") {
      return otpStep === "phone" ? mobileOtpPhoneValidators : mobileOtpCodeValidators;
    }
    return mobilePasswordValidators;
  };
  const {
    values: formData,
    errors,
    touched,
    setValue,
    handleBlur,
    validateAll,
    firstErrorField,
    reset,
    setErrors,
  } = useFormValidation<LoginFormData>({
    initialValues: initialFormData,
    validators: tab === "email" ? emailValidators : getMobileValidators(),
    validateOnChange: true,
    validateOnBlur: true,
  });

  // Clear errors when switching tabs or mobile mode
  useEffect(() => {
    setErrors({});
    setAuthError(null);
  }, [tab, setErrors]);

  // Reset OTP step when switching to password mode or changing tab
  useEffect(() => {
    if (tab !== "mobile" || mobileLoginMode === "password") {
      setOtpStep("phone");
      setValue("otp", "");
    }
  }, [tab, mobileLoginMode, setValue]);

  // Clear auth error when user starts typing
  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const { name, value } = e.target;
      setValue(name as keyof LoginFormData, value);
      // Clear auth error when user modifies relevant field
      if (authError?.field === name || authError?.type === "generic_error") {
        setAuthError(null);
      }
    },
    [setValue, authError]
  );

  // Handle field blur for validation
  const handleFieldBlur = useCallback(
    (fieldName: keyof LoginFormData) => () => {
      handleBlur(fieldName);
    },
    [handleBlur]
  );

  // Focus the first field with an error
  const focusFirstError = useCallback(() => {
    if (firstErrorField) {
      const element = document.getElementById(firstErrorField as string);
      element?.focus();
    }
  }, [firstErrorField]);

  // Handle tab change
  const handleTabChange = useCallback((newTab: LoginTab) => {
    setTab(newTab);
    // Focus the appropriate input after tab change
    setTimeout(() => {
      const inputId = newTab === "email" ? "email" : "phone";
      document.getElementById(inputId)?.focus();
    }, 0);
  }, []);

  /**
   * Looks up email by phone number from the database.
   * Returns email if found, or sets appropriate auth error.
   */
  async function lookupEmailByPhone(phoneNumber: string): Promise<string | null> {
    try {
      const response = await fetch("/api/auth/lookup-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumber }),
      });

      const data = await response.json();

      if (response.ok && data.ok && data.email) {
        return data.email;
      }

      if (response.status === 404) {
        // Phone number not registered - set specific error with signup CTA
        setAuthError({
          type: "not_registered",
          message: "This phone number is not registered.",
          field: "phone",
        });
        return null;
      }

      // Generic error from server
      setAuthError({
        type: "generic_error",
        message: data.error || "Failed to find account. Please try again.",
      });
      return null;
    } catch {
      // Network error
      setAuthError({
        type: "network_error",
        message: "Unable to connect. Please check your internet connection and try again.",
      });
      return null;
    }
  }

  /**
   * Checks if an email exists in the database before authentication.
   * This helps distinguish "not registered" vs "wrong password" errors.
   */
  async function checkEmailExists(email: string): Promise<boolean> {
    try {
      const response = await fetch(
        `/api/auth/check-email?email=${encodeURIComponent(email)}`
      );
      const data = await response.json();
      return data.ok && data.exists;
    } catch {
      // On network error, proceed with auth anyway (Supabase will handle it)
      return true;
    }
  }

  /** Send OTP to phone (step 1 of OTP flow) */
  async function handleSendOtp(e?: React.FormEvent | React.MouseEvent) {
    e?.preventDefault();
    setAuthError(null);
    const isValid = validateAll();
    if (!isValid) {
      focusFirstError();
      toast.error("Please enter a valid phone number");
      return;
    }
    const phone = normalizePhoneForE164(formData.phone as string);
    setIsLoading(true);
    try {
      const supabase = createSupabaseBrowser();
      const { error } = await supabase.auth.signInWithOtp({ phone });
      if (error) {
        setAuthError({
          type: "generic_error",
          message: error.message || "Failed to send OTP. Please try again.",
          field: "phone",
        });
        setIsLoading(false);
        return;
      }
      toast.success("OTP sent! Check your phone.");
      setOtpStep("otp");
      setValue("otp", "");
    } catch {
      setAuthError({
        type: "network_error",
        message: "Failed to send OTP. Please check your connection.",
      });
    } finally {
      setIsLoading(false);
    }
  }

  /** Verify OTP and sign in (step 2 of OTP flow) */
  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const isValid = validateAll();
    if (!isValid) {
      focusFirstError();
      toast.error("Please enter the 6-digit code");
      return;
    }
    const phone = normalizePhoneForE164(formData.phone as string);
    const token = (formData.otp as string).trim();
    setIsLoading(true);
    try {
      const supabase = createSupabaseBrowser();
      const { data, error } = await supabase.auth.verifyOtp({
        phone,
        token,
        type: "sms",
      });
      if (error) {
        setAuthError({
          type: "generic_error",
          message: error.message || "Invalid or expired code. Please try again.",
          field: "otp",
        });
        setIsLoading(false);
        return;
      }
      if (data?.user) {
        setIsAuthSuccess(true);
        setAuthLoadingStep("loading-profile");
        toast.success("Signed in successfully!");
        setTimeout(() => {
          setAuthLoadingStep("loading-workspace");
          setTimeout(() => {
            setAuthLoadingStep("redirecting");
            router.push(redirectUrl || "/dashboard");
          }, 400);
        }, 400);
      }
    } catch {
      setAuthError({
        type: "network_error",
        message: "An unexpected error occurred. Please try again.",
      });
    } finally {
      setIsLoading(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();

    // OTP flow uses separate handlers
    if (tab === "mobile" && mobileLoginMode === "otp") {
      if (otpStep === "otp") {
        handleVerifyOtp(e);
      } else {
        // Step "phone": Enter triggers Send OTP
        handleSendOtp(e);
      }
      return;
    }

    // Clear any previous auth errors
    setAuthError(null);

    // Validate all fields based on current tab
    const isValid = validateAll();
    if (!isValid) {
      focusFirstError();
      toast.error("Please fix the errors in the form");
      return;
    }

    setIsLoading(true);

    try {
      let emailToUse: string;

      if (tab === "mobile") {
        // Phone login: look up the associated email first
        const foundEmail = await lookupEmailByPhone(formData.phone.trim());
        if (!foundEmail) {
          // Error already set by lookupEmailByPhone
          setIsLoading(false);
          return;
        }
        emailToUse = foundEmail;
      } else {
        // Email login: first check if email exists to provide better error messages
        emailToUse = formData.email.trim();
        const emailExists = await checkEmailExists(emailToUse);

        if (!emailExists) {
          // Email not registered - show specific error with signup CTA
          setAuthError({
            type: "not_registered",
            message: "This email address is not registered.",
            field: "email",
          });
          setIsLoading(false);
          return;
        }
      }

      // Authenticate with Supabase using email + password
      const supabase = createSupabaseBrowser();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailToUse,
        password: formData.password,
      });

      // If we have a user (valid credentials), let them in regardless of email confirmation
      if (data?.user) {
        // Show loading overlay with success state
        setIsAuthSuccess(true);
        setAuthLoadingStep("loading-profile");
        toast.success("Signed in successfully!");

        // Brief delay to show loading state, then redirect
        setTimeout(() => {
          setAuthLoadingStep("loading-workspace");
          setTimeout(() => {
            setAuthLoadingStep("redirecting");
            router.push(redirectUrl || "/dashboard");
          }, 400);
        }, 400);
        return;
      }

      // Only handle errors if we don't have a valid user session
      if (error) {
        // Handle specific error cases
        if (error.message.includes("Invalid login credentials")) {
          // Since we already checked email exists, this must be wrong password
          setAuthError({
            type: "invalid_password",
            message: "Incorrect password. Please try again.",
            field: "password",
          });
        } else {
          // Generic authentication error
          setAuthError({
            type: "generic_error",
            message: error.message || "Authentication failed. Please try again.",
          });
        }
        setIsLoading(false);
        return;
      }
    } catch {
      setAuthError({
        type: "network_error",
        message: "An unexpected error occurred. Please check your connection and try again.",
      });
    } finally {
      setIsLoading(false);
    }
  }

  /**
   * Initiates OAuth sign-in flow using Supabase Auth.
   * Supabase handles the redirect to the provider's consent screen.
   * The callback route handles session exchange, profile check, and redirect.
   * - New users (no profile) → /onboarding
   * - Existing users → /dashboard
   */
  async function handleOAuthSignIn(provider: "google" | "azure") {
    setIsOAuthLoading(provider === "azure" ? "microsoft" : "google");
    try {
      const supabase = createSupabaseBrowser();
      // Use the redirect URL if provided, otherwise default to dashboard
      const nextUrl = redirectUrl || "/dashboard";
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          // Redirect to auth callback which handles profile check
          // and redirects appropriately (new users to onboarding, existing to destination)
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextUrl)}`,
        },
      });
      if (error) {
        toast.error(`OAuth error: ${error.message}`);
        setIsOAuthLoading(null);
      }
      // If successful, user will be redirected to the provider's login page
    } catch {
      toast.error("Failed to initiate OAuth sign-in");
      setIsOAuthLoading(null);
    }
  }

  return (
    <>
      {/* Auth Loading Overlay - shown after successful authentication */}
      <AuthLoadingOverlay isVisible={isAuthSuccess} step={authLoadingStep} />

      <div className="min-h-screen grid grid-cols-1 md:grid-cols-2">
      {/* Branding Area */}
      <div className="relative hidden md:flex items-center justify-center bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 p-8 text-white">
        <div className="max-w-md space-y-4">
          <div className="flex items-center gap-3">
            <Image src="/globe.svg" alt="Company logo" width={32} height={32} className="invert" />
            <span className="text-2xl font-semibold">{process.env.APP_NAME || "TaskPilot"}</span>
          </div>
          <p className="text-white/90">
            TaskPilot helps teams manage work efficiently with a modern, JIRA-like Kanban experience.
            Organize tasks, collaborate in real time, and ship with confidence.
          </p>
          <p className="text-white/80">
            This is a development build showcasing the new login experience with company branding.
          </p>
        </div>
      </div>

      {/* Login Form Area */}
      <div className="flex items-center justify-center p-6">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Sign in</CardTitle>
            <CardDescription>Welcome back to {process.env.APP_NAME || "TaskPilot"}</CardDescription>
          </CardHeader>
          <CardContent>
            {/* Check Email Message - shown after successful signup */}
            {showCheckEmailMessage && (
              <div
                role="alert"
                className="mb-6 rounded-lg p-4 bg-green-50 border border-green-200 text-green-800 dark:bg-green-900/20 dark:border-green-800 dark:text-green-200"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 flex-shrink-0 mt-0.5 text-green-600 dark:text-green-400" />
                  <div className="space-y-1">
                    <p className="font-medium">Account created successfully!</p>
                    <p className="text-sm opacity-90">
                      We&apos;ve sent a verification link to your email. Please check your inbox and click the link to verify your account before signing in.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Error from URL param - shown when redirected with error */}
            {errorParam && !showCheckEmailMessage && (
              <div
                role="alert"
                className="mb-6 rounded-lg p-4 bg-red-50 border border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-200"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 flex-shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                  <p className="font-medium">{errorParam}</p>
                </div>
              </div>
            )}

            {/* Invitation Banner - shown when user came from invitation link */}
            {isInvitationLogin && !showCheckEmailMessage && !errorParam && (
              <div
                role="alert"
                className="mb-6 rounded-lg p-4 bg-blue-50 border border-blue-200 text-blue-800 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-200"
              >
                <div className="flex items-start gap-3">
                  <Mail className="h-5 w-5 flex-shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                  <div className="space-y-1">
                    <p className="font-medium">You have a pending invitation!</p>
                    <p className="text-sm opacity-90">
                      Sign in to accept your organization invitation. After signing in, you&apos;ll be redirected back to complete the process.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* OAuth Buttons */}
            <div className="mb-6 flex gap-3 justify-center">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => handleOAuthSignIn("google")}
                disabled={isOAuthLoading !== null || isLoading}
                aria-label="Sign in with Google"
                title="Sign in with Google"
                className="h-11 w-11 rounded-full hover:bg-gray-100 disabled:opacity-50"
              >
                {isOAuthLoading === "google" ? (
                  <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                ) : (
                  <FcGoogle className="h-5 w-5" />
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => handleOAuthSignIn("azure")}
                disabled={isOAuthLoading !== null || isLoading}
                aria-label="Sign in with Microsoft"
                title="Sign in with Microsoft"
                className="h-11 w-11 rounded-full hover:bg-gray-100 disabled:opacity-50"
              >
                {isOAuthLoading === "microsoft" ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[#00A4EF]" />
                ) : (
                  <BsMicrosoft className="h-5 w-5 text-[#00A4EF]" />
                )}
              </Button>
            </div>

            {/* Divider */}
            <div className="mb-6 flex items-center gap-3">
              <div className="flex-1 border-t border-gray-200" />
              <span className="text-xs text-muted-foreground font-medium">or continue with</span>
              <div className="flex-1 border-t border-gray-200" />
            </div>

            {/* Authentication Method Tabs */}
            <div
              role="tablist"
              aria-label="Authentication method"
              className="mb-4 grid grid-cols-2 gap-2 rounded-md bg-muted p-1"
            >
              <button
                role="tab"
                id="tab-mobile"
                aria-selected={tab === "mobile"}
                aria-controls="tabpanel-mobile"
                tabIndex={tab === "mobile" ? 0 : -1}
                className={`flex items-center justify-center gap-2 text-sm rounded-md px-3 py-2 font-medium transition-all ${
                  tab === "mobile"
                    ? "bg-background shadow text-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-background/50"
                }`}
                onClick={() => handleTabChange("mobile")}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") handleTabChange("email");
                  if (e.key === "ArrowLeft") handleTabChange("mobile");
                }}
                type="button"
                disabled={isLoading}
              >
                <Phone className="h-4 w-4" />
                Mobile
              </button>
              <button
                role="tab"
                id="tab-email"
                aria-selected={tab === "email"}
                aria-controls="tabpanel-email"
                tabIndex={tab === "email" ? 0 : -1}
                className={`flex items-center justify-center gap-2 text-sm rounded-md px-3 py-2 font-medium transition-all ${
                  tab === "email"
                    ? "bg-background shadow text-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-background/50"
                }`}
                onClick={() => handleTabChange("email")}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") handleTabChange("email");
                  if (e.key === "ArrowLeft") handleTabChange("mobile");
                }}
                type="button"
                disabled={isLoading}
              >
                <Mail className="h-4 w-4" />
                Email
              </button>
            </div>

            <form
              onSubmit={onSubmit}
              className="space-y-4"
              aria-label="Sign in form"
              noValidate
            >
              {/* Live region for form-level announcements */}
              <div aria-live="assertive" aria-atomic="true" className="sr-only">
                {authError && authError.message}
                {Object.values(errors).filter(Boolean).length > 0 &&
                  `Form has ${Object.values(errors).filter(Boolean).length} errors`}
              </div>

              {/* Auth Error Display - Shows specific error with actionable CTAs */}
              {authError && (
                <div
                  role="alert"
                  className={`rounded-lg p-4 text-sm ${
                    authError.type === "not_registered"
                      ? "bg-amber-50 border border-amber-200 text-amber-800 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-200"
                      : authError.type === "invalid_password"
                      ? "bg-red-50 border border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-200"
                      : authError.type === "email_not_confirmed"
                      ? "bg-blue-50 border border-blue-200 text-blue-800 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-200"
                      : "bg-red-50 border border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-200"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 mt-0.5">
                      {authError.type === "not_registered" && (
                        <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                      )}
                      {authError.type === "invalid_password" && (
                        <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
                      )}
                      {authError.type === "email_not_confirmed" && (
                        <Mail className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                      )}
                      {(authError.type === "network_error" || authError.type === "generic_error") && (
                        <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
                      )}
                    </div>
                    <div className="flex-1 space-y-2">
                      <p className="font-medium">{authError.message}</p>

                      {/* Signup CTA for "not registered" error */}
                      {authError.type === "not_registered" && (
                        <div className="flex items-center gap-2 text-sm">
                          <span>Would you like to create an account?</span>
                          <Link
                            href="/signup"
                            className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300 hover:underline"
                          >
                            Sign up
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        </div>
                      )}

                      {/* Forgot password reminder for wrong password */}
                      {authError.type === "invalid_password" && (
                        <div className="flex items-center gap-2 text-sm">
                          <span>Can&apos;t remember your password?</span>
                          <Link
                            href="/forgot-password"
                            className="font-semibold text-red-700 dark:text-red-300 hover:underline"
                          >
                            Reset it here
                          </Link>
                        </div>
                      )}

                      {/* Resend verification hint for unconfirmed email */}
                      {authError.type === "email_not_confirmed" && (
                        <p className="text-sm opacity-80">
                          Didn&apos;t receive the email? Check your spam folder or contact support.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab Panels */}
              {tab === "mobile" ? (
                <div
                  role="tabpanel"
                  id="tabpanel-mobile"
                  aria-labelledby="tab-mobile"
                  className="space-y-4"
                >
                  <FormField
                    id="phone"
                    label="Phone Number"
                    required
                    error={errors.phone}
                    touched={touched.phone}
                    showSuccess
                    disabled={isLoading || (mobileLoginMode === "otp" && otpStep === "otp")}
                    hint={
                      mobileLoginMode === "otp" && otpStep === "otp"
                        ? `Code sent to ${formData.phone}`
                        : "Enter your phone number with country code"
                    }
                  >
                    <Input
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      placeholder="+91 98765 43210"
                      value={formData.phone}
                      onChange={handleChange}
                      onBlur={handleFieldBlur("phone")}
                      autoComplete="tel"
                      autoFocus={tab === "mobile" && otpStep === "phone"}
                      disabled={isLoading || (mobileLoginMode === "otp" && otpStep === "otp")}
                    />
                  </FormField>

                  {/* OTP input - shown when OTP mode and step 2 */}
                  {mobileLoginMode === "otp" && otpStep === "otp" && (
                    <>
                      <FormField
                        id="otp"
                        label="Verification Code"
                        required
                        error={errors.otp}
                        touched={touched.otp}
                        disabled={isLoading}
                        hint="Enter the 6-digit code sent to your phone"
                      >
                        <Input
                          name="otp"
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          placeholder="123456"
                          value={formData.otp}
                          onChange={handleChange}
                          onBlur={handleFieldBlur("otp")}
                          autoComplete="one-time-code"
                          autoFocus
                          disabled={isLoading}
                          className="text-center text-lg tracking-[0.5em] font-mono"
                        />
                      </FormField>
                      <div className="text-right -mt-1">
                        <button
                          type="button"
                          onClick={handleSendOtp}
                          disabled={isLoading}
                          className="text-xs text-primary hover:underline font-medium"
                        >
                          Resend OTP
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div
                  role="tabpanel"
                  id="tabpanel-email"
                  aria-labelledby="tab-email"
                >
                  <FormField
                    id="email"
                    label="Email Address"
                    required
                    error={errors.email}
                    touched={touched.email}
                    showSuccess
                    disabled={isLoading}
                    hint="Enter your registered email address"
                  >
                    <Input
                      name="email"
                      type="email"
                      placeholder="you@example.com"
                      value={formData.email}
                      onChange={handleChange}
                      onBlur={handleFieldBlur("email")}
                      autoComplete="email"
                      autoFocus={tab === "email"}
                      disabled={isLoading}
                    />
                  </FormField>
                </div>
              )}

              {/* Password Input - hidden when mobile OTP mode */}
              {!(tab === "mobile" && mobileLoginMode === "otp") && (
                <div className="space-y-2">
                  <FormField
                    id="password"
                    label="Password"
                    required={tab === "email" || mobileLoginMode === "password"}
                    error={errors.password}
                    touched={touched.password}
                    disabled={isLoading}
                  >
                    <PasswordInput
                      name="password"
                      placeholder="Enter your password"
                      value={formData.password}
                      onChange={handleChange}
                      onBlur={handleFieldBlur("password")}
                      autoComplete="current-password"
                      disabled={isLoading}
                    />
                  </FormField>

                  {/* Forgot Password Link */}
                  <div className="flex items-center justify-between">
                    {tab === "mobile" && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileLoginMode(mobileLoginMode === "password" ? "otp" : "password");
                          setOtpStep("phone");
                          setAuthError(null);
                        }}
                        className="text-xs text-primary hover:underline font-medium"
                      >
                        {mobileLoginMode === "password" ? "Login with OTP" : "Login with password"}
                      </button>
                    )}
                    <Link
                      href="/forgot-password"
                      className="text-xs text-primary hover:underline font-medium ml-auto"
                    >
                      Forgot password?
                    </Link>
                  </div>
                </div>
              )}

              {/* Mobile OTP: Send OTP button (step 1) */}
              {tab === "mobile" && mobileLoginMode === "otp" && otpStep === "phone" && (
                <div className="space-y-2">
                  <Button
                    type="button"
                    className="w-full"
                    disabled={isLoading || isOAuthLoading !== null}
                    onClick={handleSendOtp}
                  >
                    {isLoading ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Sending OTP...
                      </span>
                    ) : (
                      "Send OTP"
                    )}
                  </Button>
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileLoginMode("password");
                        setOtpStep("phone");
                        setAuthError(null);
                      }}
                      className="text-xs text-primary hover:underline font-medium"
                    >
                      Login with password
                    </button>
                  </div>
                </div>
              )}

              {/* Mobile OTP step 2: Back to phone / Login with password */}
              {tab === "mobile" && mobileLoginMode === "otp" && otpStep === "otp" && (
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setOtpStep("phone");
                      setValue("otp", "");
                      setAuthError(null);
                    }}
                    className="text-primary hover:underline font-medium"
                  >
                    Change number
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileLoginMode("password");
                      setOtpStep("phone");
                      setValue("otp", "");
                      setAuthError(null);
                    }}
                    className="text-primary hover:underline font-medium"
                  >
                    Login with password
                  </button>
                </div>
              )}

              {/* Submit Button - Sign In or Verify OTP */}
              {!(tab === "mobile" && mobileLoginMode === "otp" && otpStep === "phone") && (
                <Button
                  type="submit"
                  className="w-full"
                  disabled={isLoading || isOAuthLoading !== null}
                >
                  {isLoading ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {tab === "mobile" && mobileLoginMode === "otp" ? "Verifying..." : "Signing in..."}
                    </span>
                  ) : tab === "mobile" && mobileLoginMode === "otp" && otpStep === "otp" ? (
                    "Verify & Sign In"
                  ) : (
                    "Sign In"
                  )}
                </Button>
              )}
            </form>

            {/* Link to signup */}
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Don&apos;t have an account?{" "}
              <Link href="/signup" className="text-primary hover:underline font-medium">
                Create an account
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
      </div>
    </>
  );
}

function LoginPageFallback() {
  return (
    <div className="min-h-screen grid grid-cols-1 md:grid-cols-2">
      <div className="relative hidden md:flex items-center justify-center bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 p-8 text-white">
        <div className="max-w-md space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 rounded bg-white/20 animate-pulse" />
            <div className="h-6 w-32 rounded bg-white/20 animate-pulse" />
          </div>
          <div className="h-4 w-full rounded bg-white/20 animate-pulse" />
          <div className="h-4 w-3/4 rounded bg-white/20 animate-pulse" />
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4">
          <div className="h-8 w-24 rounded bg-muted animate-pulse" />
          <div className="h-4 w-48 rounded bg-muted animate-pulse" />
          <div className="space-y-3 mt-6">
            <div className="h-10 w-full rounded bg-muted animate-pulse" />
            <div className="h-10 w-full rounded bg-muted animate-pulse" />
            <div className="h-10 w-full rounded bg-muted animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginPageFallback />}>
      <LoginPageContent />
    </Suspense>
  );
}
