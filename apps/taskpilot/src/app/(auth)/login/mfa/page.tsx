"use client";

import { Suspense, useCallback, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AuthLayout, AuthLayoutFallback } from "@/components/auth/AuthLayout";
import { MfaChallengeForm } from "@/components/auth/MfaChallengeForm";
import AuthLoadingOverlay, { type AuthLoadingStep } from "@/components/auth/AuthLoadingOverlay";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { safeInternalPath } from "@/lib/auth/safe-redirect";

function MfaChallengePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = safeInternalPath(searchParams.get("redirect"), "/dashboard");
  const [isAuthSuccess, setIsAuthSuccess] = useState(false);
  const [authLoadingStep, setAuthLoadingStep] = useState<AuthLoadingStep>("authenticating");
  const [isSigningOut, setIsSigningOut] = useState(false);

  const onVerified = useCallback(() => {
    setIsAuthSuccess(true);
    setAuthLoadingStep("loading-profile");
    toast.success("Signed in successfully!");
    setTimeout(() => {
      setAuthLoadingStep("loading-workspace");
      setTimeout(() => {
        setAuthLoadingStep("redirecting");
        router.push(redirectUrl);
        router.refresh();
      }, 400);
    }, 400);
  }, [redirectUrl, router]);

  async function handleBackToLogin() {
    setIsSigningOut(true);
    try {
      const supabase = createSupabaseBrowser();
      await supabase.auth.signOut();
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <>
      <AuthLoadingOverlay isVisible={isAuthSuccess} step={authLoadingStep} />
      <AuthLayout>
        <Card className="w-full border-white/50 bg-card/95 shadow-xl backdrop-blur-md md:border-border/60 md:bg-card">
          <CardHeader className="space-y-1 pb-2">
            <CardTitle className="text-2xl font-semibold tracking-tight">
              Two-step verification
            </CardTitle>
            <CardDescription>
              Enter the 6-digit code from your authenticator app.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <MfaChallengeForm onVerified={onVerified} disabled={isAuthSuccess} />
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              disabled={isAuthSuccess}
              loading={isSigningOut}
              onClick={() => void handleBackToLogin()}
            >
              Back to login
            </Button>
          </CardContent>
        </Card>
      </AuthLayout>
    </>
  );
}

export default function MfaChallengePage() {
  return (
    <Suspense fallback={<AuthLayoutFallback />}>
      <MfaChallengePageContent />
    </Suspense>
  );
}
