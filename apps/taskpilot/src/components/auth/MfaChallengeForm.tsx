"use client";

import { useState, type FormEvent } from "react";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { useFormValidation, type FieldConfig } from "@/lib/hooks/useFormValidation";
import { validateOtp } from "@/lib/validations/form-validation";

interface MfaChallengeFormData extends Record<string, unknown> {
  otp: string;
}

const validators: Partial<Record<keyof MfaChallengeFormData, FieldConfig>> = {
  otp: { validator: (v) => validateOtp(v as string) },
};

interface MfaChallengeFormProps {
  onVerified: () => void;
  disabled?: boolean;
}

export function MfaChallengeForm({ onVerified, disabled }: MfaChallengeFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    values: formData,
    errors,
    touched,
    setValue,
    validateAll,
    handleBlur,
    reset,
  } = useFormValidation<MfaChallengeFormData>({
    initialValues: { otp: "" },
    validators,
  });

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    setFormError(null);
    setValue("otp", e.target.value.replace(/\D/g, "").slice(0, 6));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!validateAll()) return;

    setIsLoading(true);
    try {
      const supabase = createSupabaseBrowser();
      const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError) {
        setFormError(listError.message);
        return;
      }

      const totp = factors?.totp.find((factor) => factor.status === "verified");
      if (!totp) {
        setFormError("No authenticator is enrolled on this account.");
        return;
      }

      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: totp.id,
        code: formData.otp as string,
      });
      if (error) {
        setFormError("Invalid or expired code. Please try again.");
        return;
      }

      reset();
      onVerified();
    } catch {
      setFormError("Could not verify the code. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  const busy = isLoading || disabled;

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate aria-label="Two-step verification">
      <div aria-live="assertive" aria-atomic="true" className="sr-only">
        {formError || errors.otp}
      </div>

      <FormField
        id="mfa-otp"
        label="Authenticator code"
        required
        error={errors.otp}
        touched={touched.otp}
        disabled={busy}
        hint="6-digit code from your authenticator app"
      >
        <Input
          name="otp"
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          value={formData.otp as string}
          onChange={handleChange}
          onBlur={() => handleBlur("otp")}
          autoFocus
          disabled={busy}
          aria-label="Verification code"
          className="text-center text-lg tracking-[0.5em] font-mono"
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

      <Button type="submit" className="w-full" loading={isLoading} loadingText="Verifying…">
        Verify
      </Button>
    </form>
  );
}
