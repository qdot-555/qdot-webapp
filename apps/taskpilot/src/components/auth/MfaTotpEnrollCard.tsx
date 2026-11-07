"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { useFormValidation, type FieldConfig } from "@/lib/hooks/useFormValidation";
import { validateOtp } from "@/lib/validations/form-validation";
import { purgeUnverifiedTotpFactors } from "@/lib/auth/mfa";

interface VerifyFormData extends Record<string, unknown> {
  otp: string;
}

const validators: Partial<Record<keyof VerifyFormData, FieldConfig>> = {
  otp: { validator: (v) => validateOtp(v as string) },
};

type EnrollState = "loading" | "idle" | "enrolling" | "enrolled";

interface EnrollingFactor {
  factorId: string;
  qrCode: string;
  secret: string;
}

interface MfaTotpEnrollCardProps {
  /** Compact layout for dialogs */
  compact?: boolean;
  onEnrolled?: () => void;
}

function dashboardHint(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes("mfa") &&
    (lower.includes("disabled") || lower.includes("not enabled") || lower.includes("enrol"))
  ) {
    return `${message} Enable TOTP in the Supabase Dashboard under Authentication → MFA.`;
  }
  return message;
}

export function MfaTotpEnrollCard({ compact, onEnrolled }: MfaTotpEnrollCardProps) {
  const [state, setState] = useState<EnrollState>("loading");
  const [enrolling, setEnrolling] = useState<EnrollingFactor | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const pendingFactorIdRef = useRef<string | null>(null);

  const {
    values: formData,
    errors,
    touched,
    setValue,
    validateAll,
    handleBlur,
    reset,
  } = useFormValidation<VerifyFormData>({
    initialValues: { otp: "" },
    validators,
  });

  const refreshFactors = useCallback(async () => {
    const supabase = createSupabaseBrowser();
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) {
      setFormError(dashboardHint(error.message));
      setState("idle");
      return;
    }
    const verified = data.totp.find((factor) => factor.status === "verified");
    if (verified) {
      setFactorId(verified.id);
      setEnrolling(null);
      setState("enrolled");
      return;
    }
    // Stale unverified factors (closed tab, skip, network drop) block re-enroll.
    await purgeUnverifiedTotpFactors(supabase);
    setFactorId(null);
    setState("idle");
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- false positive: refreshFactors only sets state after listFactors resolves
    void refreshFactors();
  }, [refreshFactors]);

  useEffect(() => {
    return () => {
      const pendingId = pendingFactorIdRef.current;
      if (!pendingId) return;
      pendingFactorIdRef.current = null;
      const supabase = createSupabaseBrowser();
      void supabase.auth.mfa.unenroll({ factorId: pendingId });
    };
  }, []);

  async function startEnroll() {
    setFormError(null);
    setIsBusy(true);
    try {
      const supabase = createSupabaseBrowser();
      await purgeUnverifiedTotpFactors(supabase);

      const enroll = (friendlyName: string) =>
        supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName,
        });

      let { data, error } = await enroll("Authenticator");
      if (error?.message.toLowerCase().includes("friendly name")) {
        ({ data, error } = await enroll(`Authenticator ${Date.now()}`));
      }
      if (error || !data || data.type !== "totp" || !data.totp) {
        setFormError(dashboardHint(error?.message || "Could not start authenticator setup."));
        return;
      }
      pendingFactorIdRef.current = data.id;
      setEnrolling({
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      });
      setState("enrolling");
      reset();
    } finally {
      setIsBusy(false);
    }
  }

  async function cancelEnroll() {
    if (!enrolling) {
      setState("idle");
      return;
    }
    setIsBusy(true);
    try {
      const supabase = createSupabaseBrowser();
      await supabase.auth.mfa.unenroll({ factorId: enrolling.factorId });
      pendingFactorIdRef.current = null;
    } finally {
      setEnrolling(null);
      setState("idle");
      setIsBusy(false);
    }
  }

  async function verifyEnroll(e: FormEvent) {
    e.preventDefault();
    if (!enrolling || !validateAll()) return;
    setFormError(null);
    setIsBusy(true);
    try {
      const supabase = createSupabaseBrowser();
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: enrolling.factorId,
        code: formData.otp as string,
      });
      if (error) {
        setFormError("Invalid or expired code. Please try again.");
        return;
      }
      toast.success("Authenticator app enabled.");
      pendingFactorIdRef.current = null;
      setEnrolling(null);
      setState("enrolled");
      setFactorId(enrolling.factorId);
      onEnrolled?.();
    } finally {
      setIsBusy(false);
    }
  }

  async function unenroll() {
    if (!factorId) return;
    setFormError(null);
    setIsBusy(true);
    try {
      const supabase = createSupabaseBrowser();
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) {
        setFormError(error.message);
        return;
      }
      await supabase.auth.refreshSession();
      toast.success("Authenticator app removed.");
      setFactorId(null);
      setState("idle");
    } finally {
      setIsBusy(false);
    }
  }

  if (state === "loading") {
    return (
      <div className="space-y-3" role="status" aria-label="Loading authenticator settings">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-full max-w-md" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!compact && (
        <div className="flex items-start gap-3">
          <div className="rounded-md bg-primary/10 p-2 text-primary shrink-0">
            {state === "enrolled" ? (
              <ShieldCheck className="h-4 w-4" />
            ) : (
              <ShieldOff className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="font-medium">Authenticator app (optional)</h3>
            <p className="text-sm text-muted-foreground mt-0.5">
              Extra protection after password, phone, or social login. You can skip this and
              enable it later.
            </p>
          </div>
        </div>
      )}

      {state === "idle" && (
        <Button type="button" onClick={() => void startEnroll()} loading={isBusy}>
          Set up authenticator
        </Button>
      )}

      {state === "enrolling" && enrolling && (
        <form onSubmit={verifyEnroll} className="space-y-4 max-w-md" noValidate>
          {enrolling.qrCode ? (
            // qr_code is a data URI SVG from Supabase Auth
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={enrolling.qrCode}
              alt="Authenticator QR code"
              className="h-40 w-40 rounded-md border bg-white p-2"
            />
          ) : null}
          <p className="text-sm text-muted-foreground">
            Scan the QR code, or enter this secret manually:{" "}
            <code className="text-foreground break-all">{enrolling.secret}</code>
          </p>
          <FormField
            id="mfa-enroll-otp"
            label="Verification code"
            required
            error={errors.otp}
            touched={touched.otp}
            disabled={isBusy}
          >
            <Input
              name="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              value={formData.otp as string}
              onChange={(e) =>
                setValue("otp", e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              onBlur={() => handleBlur("otp")}
              disabled={isBusy}
              className="text-center text-lg tracking-[0.5em] font-mono"
            />
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={isBusy} loadingText="Verifying…">
              Verify and enable
            </Button>
            <Button type="button" variant="ghost" disabled={isBusy} onClick={() => void cancelEnroll()}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {state === "enrolled" && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Authenticator is enabled. You will be asked for a code at sign-in.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void unenroll()}
            loading={isBusy}
            loadingText="Removing…"
          >
            Remove authenticator
          </Button>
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
    </div>
  );
}
