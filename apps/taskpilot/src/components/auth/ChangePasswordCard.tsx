"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FormField } from "@/components/ui/form-field";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordStrengthMeter } from "@/components/ui/password-strength-meter";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { useFormValidation, type FieldConfig } from "@/lib/hooks/useFormValidation";
import {
  validatePassword,
  validateConfirmPassword,
  validatePasswordLogin,
} from "@/lib/validations/form-validation";

interface ChangePasswordFormData extends Record<string, unknown> {
  currentPassword: string;
  password: string;
  confirmPassword: string;
}

interface ChangePasswordCardProps {
  /** Account email used for re-authentication when changing an existing password. */
  email: string;
}

type Mode = "loading" | "change" | "set";

/**
 * Signed-in Change password / Set password UI (Profile → Security).
 *
 * - Change: user knows current password → stays signed in.
 * - Set: OAuth/phone-only account with no email password yet.
 *
 * Forgot password (email recovery) is a separate flow at /forgot-password.
 */
export function ChangePasswordCard({ email }: ChangePasswordCardProps) {
  const [mode, setMode] = useState<Mode>("loading");
  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function detectMode() {
      const supabase = createSupabaseBrowser();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (cancelled) return;

      // Email/password accounts have an "email" identity. OAuth/phone-only
      // accounts set a password for the first time without a current password.
      const identities = user?.identities ?? [];
      const hasEmailProvider = identities.some((i) => i.provider === "email");
      setMode(hasEmailProvider ? "change" : "set");
    }
    void detectMode();
    return () => {
      cancelled = true;
    };
  }, []);

  const isChange = mode === "change";

  const validators: Partial<
    Record<keyof ChangePasswordFormData, FieldConfig>
  > = {
    ...(isChange
      ? {
          currentPassword: {
            validator: (v) => validatePasswordLogin(v as string),
          },
        }
      : {}),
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

  const {
    values: formData,
    errors,
    touched,
    setValue,
    handleBlur,
    validateAll,
    firstErrorField,
    reset,
  } = useFormValidation<ChangePasswordFormData>({
    initialValues: {
      currentPassword: "",
      password: "",
      confirmPassword: "",
    },
    validators,
    validateOnChange: false,
    validateOnBlur: true,
  });

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const { name, value } = e.target;
      setValue(name as keyof ChangePasswordFormData, value);
      setFormError(null);
      setSuccessMessage(null);
    },
    [setValue]
  );

  const handleFieldBlur = useCallback(
    (fieldName: keyof ChangePasswordFormData) => () => {
      handleBlur(fieldName);
    },
    [handleBlur]
  );

  async function onSubmit() {
    setFormError(null);
    setSuccessMessage(null);

    const isValid = validateAll();
    if (!isValid) {
      if (firstErrorField) {
        document.getElementById(firstErrorField as string)?.focus();
      }
      toast.error("Please fix the errors in the form");
      return;
    }

    if (!email) {
      setFormError("Your account email is required to change the password.");
      return;
    }

    const newPassword = formData.password as string;
    const currentPassword = formData.currentPassword as string;

    if (isChange && newPassword === currentPassword) {
      setFormError("New password must be different from your current password.");
      return;
    }

    setIsLoading(true);
    try {
      const supabase = createSupabaseBrowser();

      if (isChange) {
        const { error: reauthError } = await supabase.auth.signInWithPassword({
          email,
          password: currentPassword,
        });
        if (reauthError) {
          if (reauthError.message.includes("Invalid login credentials")) {
            setFormError("Current password is incorrect.");
          } else {
            setFormError(reauthError.message || "Could not verify password.");
          }
          return;
        }
      }

      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        setFormError(error.message || "Failed to update password.");
        return;
      }

      reset();
      setMode("change");
      const message = isChange
        ? "Password changed. You are still signed in."
        : "Password set. You can now sign in with email and password.";
      setSuccessMessage(message);
      toast.success(message);
    } catch {
      setFormError("An unexpected error occurred. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  if (mode === "loading") {
    return (
      <div
        className="rounded-lg border bg-card p-4 space-y-3"
        role="status"
        aria-busy="true"
        aria-label="Loading password settings"
      >
        <div className="flex items-start gap-3">
          <Skeleton className="h-8 w-8 shrink-0 rounded-md" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-full max-w-sm" />
          </div>
        </div>
        <Skeleton className="h-10 w-full max-w-md" />
        <Skeleton className="h-10 w-full max-w-md" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <div className="rounded-md bg-primary/10 p-2 text-primary shrink-0">
          <KeyRound className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <h3 className="font-medium">
            {isChange ? "Change password" : "Set a password"}
          </h3>
          <p className="text-sm text-muted-foreground mt-0.5">
            {isChange
              ? "Enter your current password, then choose a new one. You will stay signed in."
              : "Add a password so you can also sign in with email. You will stay signed in."}
          </p>
        </div>
      </div>

      {/* Not a <form> — ProfileForm already wraps tabs in a form (no nesting). */}
      <div className="space-y-4 max-w-md">
        {isChange && (
          <FormField
            id="currentPassword"
            label="Current password"
            required
            error={errors.currentPassword}
            touched={touched.currentPassword}
            disabled={isLoading}
          >
            <PasswordInput
              name="currentPassword"
              placeholder="Enter current password"
              value={formData.currentPassword as string}
              onChange={handleChange}
              onBlur={handleFieldBlur("currentPassword")}
              autoComplete="current-password"
              disabled={isLoading}
            />
          </FormField>
        )}

        <FormField
          id="password"
          label={isChange ? "New password" : "Password"}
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

        <PasswordStrengthMeter
          password={formData.password as string}
          showRequirements
          showStrengthBar
        />

        <FormField
          id="confirmPassword"
          label={isChange ? "Confirm new password" : "Confirm password"}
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

        {successMessage && (
          <div
            role="status"
            className="rounded-lg p-3 text-sm bg-green-50 border border-green-200 text-green-800 dark:bg-green-900/20 dark:border-green-800 dark:text-green-200"
          >
            {successMessage}
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="rounded-lg p-3 text-sm bg-red-50 border border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-200"
          >
            {formError}
          </div>
        )}

        <Button
          type="button"
          loading={isLoading}
          loadingText="Saving…"
          onClick={() => void onSubmit()}
        >
          {isChange ? "Change password" : "Set password"}
        </Button>

        {isChange && (
          <p className="text-sm text-muted-foreground">
            Forgot your current password?{" "}
            <Link
              href="/forgot-password"
              className="text-primary font-medium hover:underline"
            >
              Reset it by email
            </Link>
            . You will set a new password from a link and sign in again.
          </p>
        )}
      </div>
    </div>
  );
}
