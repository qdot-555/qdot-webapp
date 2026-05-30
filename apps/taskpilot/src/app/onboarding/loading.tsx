import { AuthLayoutFallback } from "@/components/auth/AuthLayout";

/**
 * Onboarding loading state — matches auth shell while the page hydrates.
 */
export default function OnboardingLoading() {
  return <AuthLayoutFallback />;
}
