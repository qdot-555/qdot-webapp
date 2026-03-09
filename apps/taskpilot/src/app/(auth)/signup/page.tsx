"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useEffect, useCallback, type FormEvent, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { FcGoogle } from "react-icons/fc";
import { BsMicrosoft } from "react-icons/bs";
import { Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordStrengthMeter } from "@/components/ui/password-strength-meter";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { useFormValidation, type FieldConfig } from "@/lib/hooks/useFormValidation";
import { useEmailAvailability } from "@/lib/hooks/useEmailAvailability";
import {
  validateName,
  validateEmail,
  validatePhone,
  validatePinCode,
  validatePassword,
  validateConfirmPassword,
  validateOptionalText,
} from "@/lib/validations/form-validation";
import AuthLoadingOverlay, { type AuthLoadingStep } from "@/components/auth/AuthLoadingOverlay";

interface SignupFormData extends Record<string, unknown> {
  name: string;
  phoneNumber: string;
  email: string;
  pinCode: string;
  city: string;
  state: string;
  country: string;
  password: string;
  confirmPassword: string;
}

const initialFormData: SignupFormData = {
  name: "",
  phoneNumber: "",
  email: "",
  pinCode: "",
  city: "",
  state: "",
  country: "",
  password: "",
  confirmPassword: "",
};

// Form validators configuration
const formValidators: Partial<Record<keyof SignupFormData, FieldConfig>> = {
  name: { validator: (v) => validateName(v as string) },
  phoneNumber: { validator: (v) => validatePhone(v as string) },
  email: { validator: (v) => validateEmail(v as string) },
  pinCode: { validator: (v) => validatePinCode(v as string) },
  city: { validator: (v) => validateOptionalText(v as string, "City") },
  state: { validator: (v) => validateOptionalText(v as string, "State") },
  country: { validator: (v) => validateOptionalText(v as string, "Country") },
  password: { validator: (v) => validatePassword(v as string) },
  confirmPassword: {
    validator: (v, allValues) =>
      validateConfirmPassword(
        (allValues?.password as string) || "",
        v as string
      ),
    dependsOn: ["password"],
  },
};

function SignupPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get("redirect");
  const invitationPending = searchParams.get("invitation") === "pending";
  const emailFromUrl = searchParams.get("email") ?? "";
  const [isLoading, setIsLoading] = useState(false);
  const [isOAuthLoading, setIsOAuthLoading] = useState<"google" | "microsoft" | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [isAuthSuccess, setIsAuthSuccess] = useState(false);
  const [authLoadingStep, setAuthLoadingStep] = useState<AuthLoadingStep>("authenticating");

  // Check if this is an invitation-related signup (org invite or customer portal invite)
  const isInvitationSignup =
    invitationPending ||
    (redirectUrl?.includes("/invite/") ?? false) ||
    (redirectUrl?.includes("/invite-customer-portal") ?? false);

  // Form validation hook
  const {
    values: formData,
    errors,
    touched,
    setValue,
    handleBlur,
    validateAll,
    getFieldState,
    firstErrorField,
    setErrors,
  } = useFormValidation({
    initialValues: { ...initialFormData, email: emailFromUrl },
    validators: formValidators,
  });

  // Email availability check
  const {
    isChecking: isCheckingEmail,
    emailExists,
    checkEmail,
  } = useEmailAvailability();

  // Check email availability when email changes
  useEffect(() => {
    const email = formData.email as string;
    if (email && touched.email) {
      checkEmail(email);
    }
  }, [formData.email, touched.email, checkEmail]);

  // Update email error if email already exists
  useEffect(() => {
    if (emailExists === true) {
      setErrors((prev) => ({
        ...prev,
        email: "This email is already registered. Please sign in instead.",
      }));
    }
  }, [emailExists, setErrors]);

  // Handle input change
  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const { name, value } = e.target;
      setValue(name as keyof SignupFormData, value);
    },
    [setValue]
  );

  // Handle field blur for validation
  const handleFieldBlur = useCallback(
    (fieldName: keyof SignupFormData) => () => {
      handleBlur(fieldName);
    },
    [handleBlur]
  );

  // Focus first error field after validation
  const focusFirstError = useCallback(() => {
    if (firstErrorField) {
      const element = document.getElementById(firstErrorField as string);
      element?.focus();
    }
  }, [firstErrorField]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();

    // Validate all fields
    const isValid = validateAll();
    if (!isValid) {
      focusFirstError();
      toast.error("Please fix the errors in the form");
      return;
    }

    // Check email availability one more time
    if (emailExists) {
      toast.error("This email is already registered");
      return;
    }

    setIsLoading(true);
    try {
      const supabase = createSupabaseBrowser();

      // Include profile data in user metadata for profile creation during email confirmation
      const { data, error } = await supabase.auth.signUp({
        email: formData.email as string,
        password: formData.password as string,
        options: {
          data: {
            display_name: formData.name as string,
            phone_number: formData.phoneNumber as string,
            pin_code: formData.pinCode as string,
            city: (formData.city as string) || null,
            state: (formData.state as string) || null,
            country: (formData.country as string) || null,
          },
          // Email confirmation link will redirect here
          emailRedirectTo: `${window.location.origin}/auth/confirm`,
        },
      });

      if (error) {
        // Handle specific error cases
        if (error.message.includes("already registered") || error.message.includes("already exists")) {
          toast.error("This email is already registered. Please sign in instead.");
          setErrors((prev) => ({
            ...prev,
            email: "This email is already registered. Please sign in instead.",
          }));
        } else {
          toast.error(error.message);
        }
        setIsLoading(false);
        return;
      }

      // Check if email confirmation is required (no session means confirmation needed)
      if (data.user && !data.session) {
        // Email confirmation is enabled - profile will be created when user confirms email
        toast.success("Account created! Please check your email to verify your account.");
        // Preserve the redirect URL and invitation context when going to login page
        let loginUrl = "/login?message=check-email";
        if (redirectUrl) {
          loginUrl += `&redirect=${encodeURIComponent(redirectUrl)}`;
        }
        if (isInvitationSignup) {
          loginUrl += "&invitation=pending";
        }
        router.push(loginUrl);
      } else if (data.session) {
        // Email confirmation is disabled - create profile now since we have a session
        const profileRes = await fetch("/api/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: formData.email,
            displayName: formData.name,
            phoneNumber: formData.phoneNumber,
            pinCode: formData.pinCode,
            city: formData.city || null,
            state: formData.state || null,
            country: formData.country || null,
          }),
        });

        if (!profileRes.ok) {
          const profileError = await profileRes.json();
          console.error("Profile creation error:", profileError);
          // Don't fail the whole signup - user is authenticated, they can complete profile later
          toast.warning("Account created but profile setup incomplete. You can complete it later.");
        } else {
          toast.success("Account created successfully!");
        }

        // Show loading overlay and redirect to intended destination or onboarding
        setIsAuthSuccess(true);
        setAuthLoadingStep("loading-workspace");

        setTimeout(() => {
          setAuthLoadingStep("redirecting");
          router.push(redirectUrl || "/onboarding");
        }, 500);
      } else {
        // Edge case: no user and no session
        toast.error("Something went wrong. Please try again.");
      }
    } catch (err) {
      console.error("Signup error:", err);
      toast.error("Failed to create account. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleOAuthSignUp(provider: "google" | "azure") {
    setIsOAuthLoading(provider === "azure" ? "microsoft" : "google");
    try {
      const supabase = createSupabaseBrowser();
      // Use the redirect URL if provided, otherwise default to onboarding
      const nextUrl = redirectUrl || "/onboarding";
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          // Redirect to auth callback which will handle profile creation
          // and redirect to the intended destination
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextUrl)}`,
        },
      });
      if (error) {
        toast.error(`OAuth error: ${error.message}`);
        setIsOAuthLoading(null);
      }
    } catch {
      toast.error("Failed to initiate OAuth sign-up");
      setIsOAuthLoading(null);
    }
  }

  return (
    <>
      {/* Auth Loading Overlay - shown after successful signup */}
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
            Create your account and start organizing your work today.
          </p>
        </div>
      </div>

      {/* Signup Form Area */}
      <div className="flex items-center justify-center p-6 overflow-y-auto">
        <Card className="w-full max-w-lg">
          <CardHeader>
            <CardTitle>Create Account</CardTitle>
            <CardDescription>Fill in your details to register for {process.env.APP_NAME || "TaskPilot"}</CardDescription>
          </CardHeader>
          <CardContent>
            {/* Invitation Banner - shown when user came from invitation link */}
            {isInvitationSignup && (
              <div
                role="alert"
                className="mb-6 rounded-lg p-4 bg-blue-50 border border-blue-200 text-blue-800 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-200"
              >
                <div className="flex items-start gap-3">
                  <Mail className="h-5 w-5 flex-shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                  <div className="space-y-1">
                    <p className="font-medium">You have a pending invitation!</p>
                    <p className="text-sm opacity-90">
                      Create an account to accept your organization invitation. After signing up, you&apos;ll be redirected to complete the process.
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
                onClick={() => handleOAuthSignUp("google")}
                disabled={isOAuthLoading !== null || isLoading}
                aria-label="Sign up with Google"
                title="Sign up with Google"
                className="h-11 w-11 rounded-full hover:bg-gray-100 disabled:opacity-50"
              >
                {isOAuthLoading === "google" ? (
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-blue-600" />
                ) : (
                  <FcGoogle className="h-5 w-5" />
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => handleOAuthSignUp("azure")}
                disabled={isOAuthLoading !== null || isLoading}
                aria-label="Sign up with Microsoft"
                title="Sign up with Microsoft"
                className="h-11 w-11 rounded-full hover:bg-gray-100 disabled:opacity-50"
              >
                {isOAuthLoading === "microsoft" ? (
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-blue-600" />
                ) : (
                  <BsMicrosoft className="h-5 w-5 text-[#00A4EF]" />
                )}
              </Button>
            </div>

            {/* Divider */}
            <div className="mb-6 flex items-center gap-3">
              <div className="flex-1 border-t border-gray-200" />
              <span className="text-xs text-muted-foreground font-medium">or continue with email</span>
              <div className="flex-1 border-t border-gray-200" />
            </div>

            <form
              onSubmit={onSubmit}
              className="space-y-4"
              aria-label="Create account form"
              noValidate
            >
              {/* Live region for form-level announcements */}
              <div aria-live="assertive" aria-atomic="true" className="sr-only">
                {Object.values(errors).filter(Boolean).length > 0 &&
                  `Form has ${Object.values(errors).filter(Boolean).length} errors`}
              </div>

              {/* Account Information Section */}
              <fieldset className="space-y-4">
                <legend className="text-sm font-medium text-muted-foreground mb-2">
                  Account Information
                </legend>

                {/* Row 1: Name and Phone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    id="name"
                    label="Name"
                    required
                    error={errors.name}
                    touched={touched.name}
                    showSuccess
                    disabled={isLoading}
                  >
                    <Input
                      name="name"
                      type="text"
                      placeholder="John Doe"
                      value={formData.name as string}
                      onChange={handleChange}
                      onBlur={handleFieldBlur("name")}
                      autoComplete="name"
                      autoFocus
                      disabled={isLoading}
                    />
                  </FormField>

                  <FormField
                    id="phoneNumber"
                    label="Phone Number"
                    required
                    error={errors.phoneNumber}
                    touched={touched.phoneNumber}
                    showSuccess
                    disabled={isLoading}
                    hint="Include country code (e.g., +91)"
                  >
                    <Input
                      name="phoneNumber"
                      type="tel"
                      inputMode="tel"
                      placeholder="+91 98765 43210"
                      value={formData.phoneNumber as string}
                      onChange={handleChange}
                      onBlur={handleFieldBlur("phoneNumber")}
                      autoComplete="tel"
                      disabled={isLoading}
                    />
                  </FormField>
                </div>

                {/* Row 2: Email and Pin Code */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    id="email"
                    label="Email"
                    required
                    error={errors.email}
                    touched={touched.email}
                    showSuccess={!isCheckingEmail}
                    disabled={isLoading}
                  >
                    <div className="relative">
                      <Input
                        name="email"
                        type="email"
                        placeholder="you@example.com"
                        value={formData.email as string}
                        onChange={handleChange}
                        onBlur={handleFieldBlur("email")}
                        autoComplete="email"
                        disabled={isLoading}
                      />
                      {isCheckingEmail && (
                        <div className="absolute right-3 top-1/2 -translate-y-1/2">
                          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                        </div>
                      )}
                    </div>
                  </FormField>

                  <FormField
                    id="pinCode"
                    label="Pin Code"
                    required
                    error={errors.pinCode}
                    touched={touched.pinCode}
                    showSuccess
                    disabled={isLoading}
                  >
                    <Input
                      name="pinCode"
                      type="text"
                      inputMode="numeric"
                      placeholder="123456"
                      value={formData.pinCode as string}
                      onChange={handleChange}
                      onBlur={handleFieldBlur("pinCode")}
                      autoComplete="postal-code"
                      disabled={isLoading}
                    />
                  </FormField>
                </div>
              </fieldset>

              {/* Contact Details Section (Optional) */}
              <fieldset className="space-y-4">
                <legend className="text-sm font-medium text-muted-foreground mb-2">
                  Location Details <span className="text-xs font-normal">(Optional)</span>
                </legend>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <FormField
                    id="city"
                    label="City"
                    error={errors.city}
                    touched={touched.city}
                    disabled={isLoading}
                  >
                    <Input
                      name="city"
                      type="text"
                      placeholder="Mumbai"
                      value={formData.city as string}
                      onChange={handleChange}
                      onBlur={handleFieldBlur("city")}
                      autoComplete="address-level2"
                      disabled={isLoading}
                    />
                  </FormField>

                  <FormField
                    id="state"
                    label="State"
                    error={errors.state}
                    touched={touched.state}
                    disabled={isLoading}
                  >
                    <Input
                      name="state"
                      type="text"
                      placeholder="Maharashtra"
                      value={formData.state as string}
                      onChange={handleChange}
                      onBlur={handleFieldBlur("state")}
                      autoComplete="address-level1"
                      disabled={isLoading}
                    />
                  </FormField>

                  <FormField
                    id="country"
                    label="Country"
                    error={errors.country}
                    touched={touched.country}
                    disabled={isLoading}
                  >
                    <Input
                      name="country"
                      type="text"
                      placeholder="India"
                      value={formData.country as string}
                      onChange={handleChange}
                      onBlur={handleFieldBlur("country")}
                      autoComplete="country-name"
                      disabled={isLoading}
                    />
                  </FormField>
                </div>
              </fieldset>

              {/* Security Section */}
              <fieldset className="space-y-4">
                <legend className="text-sm font-medium text-muted-foreground mb-2">
                  Security
                </legend>

                {/* Password Field */}
                <FormField
                  id="password"
                  label="Password"
                  required
                  error={errors.password}
                  touched={touched.password}
                  disabled={isLoading}
                >
                  <PasswordInput
                    name="password"
                    placeholder="Create a strong password"
                    value={formData.password as string}
                    onChange={handleChange}
                    onBlur={handleFieldBlur("password")}
                    autoComplete="new-password"
                    disabled={isLoading}
                  />
                </FormField>

                {/* Password Strength Meter */}
                <PasswordStrengthMeter
                  password={formData.password as string}
                  showRequirements
                  showStrengthBar
                />

                {/* Confirm Password Field */}
                <FormField
                  id="confirmPassword"
                  label="Confirm Password"
                  required
                  error={errors.confirmPassword}
                  touched={touched.confirmPassword}
                  showSuccess
                  disabled={isLoading}
                >
                  <PasswordInput
                    name="confirmPassword"
                    placeholder="Re-enter your password"
                    value={formData.confirmPassword as string}
                    onChange={handleChange}
                    onBlur={handleFieldBlur("confirmPassword")}
                    autoComplete="new-password"
                    disabled={isLoading}
                  />
                </FormField>
              </fieldset>

              {/* Terms Agreement */}
              <div className="flex items-start gap-3 pt-2">
                <input
                  type="checkbox"
                  id="terms"
                  checked={agreedToTerms}
                  onChange={(e) => setAgreedToTerms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                  disabled={isLoading}
                />
                <label htmlFor="terms" className="text-xs text-muted-foreground leading-relaxed">
                  I agree to the{" "}
                  <Link href="/terms" className="text-primary hover:underline font-medium">
                    Terms of Service
                  </Link>{" "}
                  and{" "}
                  <Link href="/privacy" className="text-primary hover:underline font-medium">
                    Privacy Policy
                  </Link>
                </label>
              </div>

              {/* Submit Button */}
              <Button
                type="submit"
                className="w-full"
                disabled={isLoading || isCheckingEmail || !agreedToTerms}
              >
                {isLoading ? (
                  <span className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Creating account...
                  </span>
                ) : (
                  "Create Account"
                )}
              </Button>
            </form>

            {/* Link to login */}
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link href="/login" className="text-primary hover:underline font-medium">
                Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
      </div>
    </>
  );
}

function SignupPageFallback() {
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
          <div className="h-8 w-32 rounded bg-muted animate-pulse" />
          <div className="h-4 w-48 rounded bg-muted animate-pulse" />
          <div className="space-y-3 mt-6">
            <div className="h-10 w-full rounded bg-muted animate-pulse" />
            <div className="h-10 w-full rounded bg-muted animate-pulse" />
            <div className="h-10 w-full rounded bg-muted animate-pulse" />
            <div className="h-10 w-full rounded bg-muted animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<SignupPageFallback />}>
      <SignupPageContent />
    </Suspense>
  );
}