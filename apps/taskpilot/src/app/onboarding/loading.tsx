import { Card, CardContent } from "@/components/ui/card";
import { LoadingOverlay } from "@/components/ui/loading-overlay";

/**
 * Onboarding loading state - shown while the onboarding page is loading.
 * This provides immediate visual feedback after signup/OAuth redirect.
 */
export default function OnboardingLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900 p-4">
      <Card className="w-full max-w-lg">
        <CardContent className="flex flex-col items-center justify-center py-12">
          <LoadingOverlay message="Setting up your account..." size="lg" className="py-0" />
        </CardContent>
      </Card>
    </div>
  );
}

