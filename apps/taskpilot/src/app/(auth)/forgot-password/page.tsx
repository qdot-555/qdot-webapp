"use client";

import Link from "next/link";
import { useState, useCallback, useEffect, type FormEvent, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  Phone,
} from "lucide-react";
import { AuthLayout, AuthLayoutFallback } from "@/components/auth/AuthLayout";
import { PhoneInput } from "@/components/auth/PhoneInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FormField } from "@/components/ui/form-field";
import { useFormValidation, type FieldConfig } from "@/lib/hooks/useFormValidation";
import { validateEmail, validatePhone } from "@/lib/validations/form-validation";
import { API } from "@/lib/api-paths";
import {
  CHANGE_PASSWORD_PATH,
  safeInternalPath,
} from "@/lib/auth/safe-redirect";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { createSupabaseRecoveryBrowser } from "@/lib/supabase/recovery-client";

type IdentifierTab = "email" | "phone";

interface ForgotFormData extends Record<string, unknown> {
  email: string;
  phone: string;
}

const emailValidators: Partial<Record<keyof ForgotFormData, FieldConfig>> = {
  email: { validator: (v) => validateEmail(v as string) },
};

const phoneValidators: Partial<Record<keyof ForgotFormData, FieldConfig>> = {
  phone: { validator: (v) => validatePhone(v as string) },
};

/**
 * Forgot / reset password (signed-out recovery).
 *
 * User does not know their password → request email link → /reset-password.
 * Distinct from Change password (signed-in, Profile → Security).
 */
function ForgotPasswordContent() {
  const searchParams = useSearchParams();
  const prefillEmail = searchParams.get("email") ?? "";
  const redirectParam = searchParams.get("redirect");
  const errorParam = searchParams.get("error");
  const safeRedirect = safeInternalPath(redirectParam, "");

  const [tab, setTab] = useState<IdentifierTab>("email");
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null | undefined>(
    undefined
  );

  useEffect(() => {
    let cancelled = false;
    async function checkSession() {
      const supabase = createSupabaseBrowser();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (cancelled) return;
      setSignedInEmail(user?.email ?? null);
    }
    void checkSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const {
    values: formData,
    errors,
    touched,
    setValue,
    handleBlur,
    validateAll,
    firstErrorField,
    setErrors,
  } = useFormValidation<ForgotFormData>({
    initialValues: {
      email: prefillEmail,
      phone: "",
    },
    validators: tab === "email" ? emailValidators : phoneValidators,
    validateOnChange: false,
    validateOnBlur: true,
  });

  const handleTabChange = useCallback(
    (newTab: string) => {
      setTab(newTab as IdentifierTab);
      setErrors({});
      setFormError(null);
    },
    [setErrors]
  );

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const { name, value } = e.target;
      setValue(name as keyof ForgotFormData, value);
      setFormError(null);
    },
    [setValue]
  );

  const handleFieldBlur = useCallback(
    (fieldName: keyof ForgotFormData) => () => {
      handleBlur(fieldName);
    },
    [handleBlur]
  );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    const isValid = validateAll();
    if (!isValid) {
      if (firstErrorField) {
        document.getElementById(firstErrorField as string)?.focus();
      }
      toast.error("Please fix the errors in the form");
      return;
    }

    setIsLoading(true);
    try {
      const body: Record<string, string> =
        tab === "email"
          ? { email: (formData.email as string).trim() }
          : { phone: (formData.phone as string).trim() };

      if (safeRedirect) {
        body.redirect = safeRedirect;
      }

      // Server rate-limits and resolves phone → email. Recovery email is sent
      // with the implicit-flow client so the link works in any browser.
      const response = await fetch(API.FORGOT_PASSWORD, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));

      if (response.status === 409 && data?.code === "duplicate_phone") {
        setFormError(
          data.error ||
            "This phone number is linked to multiple accounts. Please contact support."
        );
        return;
      }

      if (response.status === 429) {
        setFormError(
          data.error || "Too many requests. Please try again shortly."
        );
        return;
      }

      if (!response.ok || !data?.ok) {
        setFormError(
          data.error || "Unable to send reset email. Please try again."
        );
        return;
      }

      if (data.sendTo && data.redirectTo) {
        const supabase = createSupabaseRecoveryBrowser();
        const { error } = await supabase.auth.resetPasswordForEmail(
          data.sendTo as string,
          { redirectTo: data.redirectTo as string }
        );

        if (error) {
          const message = error.message ?? "";
          const waitMatch = message.match(
            /only request this after\s+(\d+)\s+seconds?/i
          );
          if (waitMatch || message.toLowerCase().includes("for security purposes")) {
            setFormError(
              waitMatch
                ? `Please wait ${waitMatch[1]} seconds before requesting another reset email.`
                : "Please wait a minute before requesting another reset email."
            );
            return;
          }

          const msg = message.toLowerCase();
          const isUnknownOrRejected =
            msg.includes("user not found") ||
            msg.includes("unable to validate email") ||
            msg.includes("email not found") ||
            (msg.includes("email address") && msg.includes("is invalid")) ||
            msg.includes("signup is disabled");

          if (!isUnknownOrRejected) {
            if (
              msg.includes("redirect") ||
              (msg.includes("url") && msg.includes("not allowed"))
            ) {
              setFormError(
                "Password reset is misconfigured. Add this app URL to the Supabase Auth redirect allow list."
              );
              return;
            }
            setFormError(
              message || "Unable to send reset email. Please try again."
            );
            return;
          }
        }
      }

      setIsSuccess(true);
      toast.success("Check your email for a reset link");
    } catch {
      setFormError(
        "Unable to connect. Please check your internet connection and try again."
      );
    } finally {
      setIsLoading(false);
    }
  }

  const loginHref = safeRedirect
    ? `/login?redirect=${encodeURIComponent(safeRedirect)}`
    : "/login";

  const isSignedIn = Boolean(signedInEmail);

  return (
    <AuthLayout>
      <Card className="w-full border-white/50 bg-card/95 shadow-xl backdrop-blur-md md:border-border/60 md:bg-card">
        <CardHeader className="space-y-1 pb-2">
          <CardTitle className="text-2xl font-semibold tracking-tight">
            Forgot password?
          </CardTitle>
          <CardDescription>
            {isSuccess
              ? "Check your inbox for the next step"
              : "We will email you a link to set a new password. You do not need to know your current password."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Signed-in users should prefer Change password, not this recovery flow */}
          {signedInEmail !== undefined && isSignedIn && !isSuccess && (
            <div
              role="status"
              className="rounded-lg p-4 bg-blue-50 border border-blue-200 text-blue-900 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-100"
            >
              <div className="flex items-start gap-3">
                <KeyRound className="h-5 w-5 flex-shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                <div className="space-y-2 flex-1 min-w-0">
                  <p className="font-medium">You are signed in</p>
                  <p className="text-sm opacity-90">
                    Signed in as{" "}
                    <span className="font-medium break-all">{signedInEmail}</span>.
                    If you know your current password, change it from your
                    account settings — you will stay signed in.
                  </p>
                  <Button asChild size="sm" className="mt-1">
                    <Link href={CHANGE_PASSWORD_PATH}>Change password</Link>
                  </Button>
                  <p className="text-xs opacity-80 pt-1">
                    Only use the form below if you forgot your current password
                    and need a reset link by email.
                  </p>
                </div>
              </div>
            </div>
          )}

          {isSuccess ? (
            <div className="space-y-6">
              <div
                role="status"
                className="rounded-lg p-4 bg-green-50 border border-green-200 text-green-800 dark:bg-green-900/20 dark:border-green-800 dark:text-green-200"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 flex-shrink-0 mt-0.5 text-green-600 dark:text-green-400" />
                  <div className="space-y-1">
                    <p className="font-medium">Check your email</p>
                    <p className="text-sm opacity-90">
                      If an account exists for that{" "}
                      {tab === "email" ? "email address" : "phone number"}, we
                      sent a link to set a new password. The link expires after
                      a short time.
                    </p>
                  </div>
                </div>
              </div>

              <p className="text-sm text-muted-foreground">
                Didn&apos;t get an email? Check spam, wait a minute, then try
                again. Phone-based requests are sent to the email on your
                profile.
              </p>

              <div className="flex flex-col gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    setIsSuccess(false);
                    setFormError(null);
                  }}
                >
                  Send another link
                </Button>
                <Button asChild variant="ghost" className="w-full">
                  <Link href={loginHref}>
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back to sign in
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              {errorParam && (
                <div
                  role="alert"
                  className="rounded-lg p-3 text-sm bg-red-50 border border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-200"
                >
                  {errorParam}
                </div>
              )}

              <Tabs value={tab} onValueChange={handleTabChange}>
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="email" className="gap-1.5">
                    <Mail className="h-3.5 w-3.5" />
                    Email
                  </TabsTrigger>
                  <TabsTrigger value="phone" className="gap-1.5">
                    <Phone className="h-3.5 w-3.5" />
                    Phone
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              {tab === "email" ? (
                <FormField
                  id="email"
                  label="Email address"
                  required
                  error={errors.email}
                  touched={touched.email}
                  disabled={isLoading}
                  hint="The email on your account"
                >
                  <Input
                    name="email"
                    type="email"
                    placeholder="you@example.com"
                    value={formData.email as string}
                    onChange={handleChange}
                    onBlur={handleFieldBlur("email")}
                    autoComplete="email"
                    autoFocus={!isSignedIn}
                    disabled={isLoading}
                  />
                </FormField>
              ) : (
                <FormField
                  id="phone"
                  label="Phone number"
                  required
                  error={errors.phone}
                  touched={touched.phone}
                  disabled={isLoading}
                  hint="We email the address linked to this phone number"
                >
                  <PhoneInput
                    value={formData.phone as string}
                    onChange={handleChange}
                    onBlur={handleFieldBlur("phone")}
                    autoFocus={!isSignedIn}
                    disabled={isLoading}
                  />
                </FormField>
              )}

              {formError && (
                <div
                  role="alert"
                  className="rounded-lg p-3 text-sm bg-red-50 border border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-200"
                >
                  {formError}
                </div>
              )}

              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Sending link…
                  </>
                ) : (
                  "Email me a reset link"
                )}
              </Button>

              <div className="text-center text-sm">
                <Link
                  href={loginHref}
                  className="inline-flex items-center justify-center gap-1 text-primary hover:underline font-medium"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to sign in
                </Link>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </AuthLayout>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<AuthLayoutFallback />}>
      <ForgotPasswordContent />
    </Suspense>
  );
}
