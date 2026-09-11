"use client";

import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: 1, label: "Welcome" },
  { id: 2, label: "Profile" },
  { id: 3, label: "Done" },
] as const;

interface OnboardingStepIndicatorProps {
  currentStep: 1 | 2 | 3;
  /** Minimal bar for in-progress steps; success hides step counts on the final screen */
  variant?: "default" | "success";
  className?: string;
}

export function OnboardingStepIndicator({
  currentStep,
  variant = "default",
  className,
}: OnboardingStepIndicatorProps) {
  const progressValue = Math.round((currentStep / STEPS.length) * 100);

  if (variant === "success") {
    return (
      <div className={cn("space-y-2", className)} aria-label="Setup complete">
        <p className="text-center text-sm font-medium text-green-700 dark:text-green-400">
          Setup complete
        </p>
        <Progress value={100} className="h-1.5" />
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", className)} aria-label="Onboarding progress">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Step {currentStep} of {STEPS.length}
        </span>
        <span className="font-medium text-foreground">
          {STEPS[currentStep - 1]?.label}
        </span>
      </div>
      <Progress value={progressValue} className="h-1.5" />
    </div>
  );
}
