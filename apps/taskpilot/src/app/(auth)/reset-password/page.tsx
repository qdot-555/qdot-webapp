"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, Loader2 } from "lucide-react";
import { AuthLayout, AuthLayoutFallback } from "@/components/auth/AuthLayout";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordStrengthMeter } from "@/components/ui/password-strength-meter";
import { createSupabaseRecoveryBrowser } from "@/lib/supabase/recovery-client";
import { establishRecoverySession } from "@/lib/auth/recovery-session";
import { useFormValidation, type FieldConfig } from "@/lib/hooks/useFormValidation";
import {
  validatePassword,
  validateConfirmPassword,
} from "@/lib/validations/form-validation";
import {
  CHANGE_PASSWORD_PATH,
  safeInternalPath,
} from "@/lib/auth/safe-redirect";

interface ResetFormData extends Record<string, unknown> {
  password: string;
  confirmPassword: string;
}

const validators: Partial<Record<keyof ResetFormData, FieldConfig>> = {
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

type PageState = "loading" | "ready" | "invalid" | "wrong_flow";

/**
 * Set a new password after clicking the email recovery link.
 *
 * Must open in the same browser that requested the reset (PKCE verifier).
 * Also accepts implicit-flow tokens in the URL hash/query.
 */
function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isRecovery = searchParams.get("recovery") === "1";
  const postResetRedirect = safeInternalPath(searchParams.get("redirect"), "");

  const [pageState, setPageState] = useState<PageState>("loading");
  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  const {
    values: formData,
    errors,
    touched,
    setValue,
    handleBlur,
    validateAll,
    firstErrorField,
  } = useFormValidation<ResetFormData>({
    initialValues: { password: "", confirmPassword: "" },
    validators,
    validateOnChange: false,
    validateOnBlur: true,
  });

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const supabase = createSupabaseRecoveryBrowser();

      if (!isRecovery) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (cancelled) return;
        setPageState(user ? "wrong_flow" : "invalid");
        return;
      }

      const result = await establishRecoverySession(supabase);
      if (cancelled) return;

      if (result.ok) {
        setPageState("ready");
        return;
      }

      setLinkError(result.error);
      setPageState("invalid");
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [isRecovery]);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const { name, value } = e.target;
      setValue(name as keyof ResetFormData, value);
      setFormError(null);
    },
    [setValue]
  );

  const handleFieldBlur = useCallback(
    (fieldName: keyof ResetFormData) => () => {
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
      const supabase = createSupabaseRecoveryBrowser();
      const { error } = await supabase.auth.updateUser({
        password: formData.password as string,
      });

      if (error) {
        setFormError(error.message || "Failed to set password.");
        return;
      }

      await supabase.auth.signOut();
      toast.success("Password set. Please sign in.");

      if (postResetRedirect) {
        router.push(
          `/login?message=password-reset&redirect=${encodeURIComponent(postResetRedirect)}`
        );
      } else {
        router.push("/login?message=password-reset");
      }
    } catch {
      setFormError("An unexpected error occurred. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  const forgotHref = postResetRedirect
    ? `/forgot-password?redirect=${encodeURIComponent(postResetRedirect)}`
    : "/forgot-password";

  return (
    <AuthLayout>
      <Card className="w-full border-white/50 bg-card/95 shadow-xl backdrop-blur-md md:border-border/60 md:bg-card">
        <CardHeader className="space-y-1 pb-2">
          <CardTitle className="text-2xl font-semibold tracking-tight">
            Set a new password
          </CardTitle>
          <CardDescription>
            Choose a new password for your account. You will sign in with it
            next.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {pageState === "loading" && (
            <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Verifying reset link…</span>
            </div>
          )}

          {pageState === "wrong_flow" && (
            <div className="space-y-6">
              <div
                role="status"
                className="rounded-lg p-4 bg-blue-50 border border-blue-200 text-blue-900 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-100"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 flex-shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-medium">Use Change password instead</p>
                    <p className="text-sm opacity-90">
                      You are already signed in. To update your password while
                      signed in, use Change password in account settings (you
                      will need your current password).
                    </p>
                  </div>
                </div>
              </div>
              <Button asChild className="w-full">
                <Link href={CHANGE_PASSWORD_PATH}>Go to Change password</Link>
              </Button>
              <Button asChild variant="ghost" className="w-full">
                <Link href={forgotHref}>I forgot my current password</Link>
              </Button>
            </div>
          )}

          {pageState === "invalid" && (
            <div className="space-y-6">
              <div
                role="alert"
                className="rounded-lg p-4 bg-red-50 border border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-200"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 flex-shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-medium">Link expired or invalid</p>
                    <p className="text-sm opacity-90">
                      {linkError ||
                        "This password reset link is no longer valid."}{" "}
                      Request a new one from the same browser you will use to
                      open the email link.
                    </p>
                  </div>
                </div>
              </div>
              <Button asChild className="w-full">
                <Link href={forgotHref}>Forgot password?</Link>
              </Button>
              <Button asChild variant="ghost" className="w-full">
                <Link href="/login">Back to sign in</Link>
              </Button>
            </div>
          )}

          {pageState === "ready" && (
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              <FormField
                id="password"
                label="New password"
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
                  autoFocus
                  disabled={isLoading}
                />
              </FormField>

              <PasswordStrengthMeter
                password={formData.password as string}
                showRequirements
                showStrengthBar
              />

              <FormField
                id="confirmPassword"
                label="Confirm new password"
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
                    Setting password…
                  </>
                ) : (
                  "Set new password"
                )}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </AuthLayout>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthLayoutFallback />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
