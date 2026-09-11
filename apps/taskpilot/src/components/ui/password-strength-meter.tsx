"use client";

import * as React from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  checkPasswordRequirements,
  getPasswordStrength,
  type PasswordRequirements,
} from "@/lib/validations/form-validation";

interface PasswordStrengthMeterProps {
  password: string;
  /** Show requirements checklist (default: true) */
  showRequirements?: boolean;
  /** Show strength bar (default: true) */
  showStrengthBar?: boolean;
  /** Custom class name */
  className?: string;
}

const requirementLabels: Record<keyof PasswordRequirements, string> = {
  minLength: "At least 8 characters",
  hasUppercase: "One uppercase letter (A-Z)",
  hasLowercase: "One lowercase letter (a-z)",
  hasNumber: "One number (0-9)",
  hasSpecialChar: "One special character (!@#$%^&*)",
};

export function PasswordStrengthMeter({
  password,
  showRequirements = true,
  showStrengthBar = true,
  className,
}: PasswordStrengthMeterProps) {
  const requirements = React.useMemo(
    () => checkPasswordRequirements(password),
    [password]
  );

  const strength = React.useMemo(
    () => getPasswordStrength(requirements),
    [requirements]
  );

  // Don't show anything if password is empty
  if (!password) {
    return null;
  }

  return (
    <div className={cn("space-y-2", className)} aria-live="polite">
      {/* Strength Bar */}
      {showStrengthBar && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Password strength:</span>
            <span
              className={cn(
                "font-medium capitalize",
                strength.label === "weak" && "text-red-600 dark:text-red-400",
                strength.label === "fair" && "text-yellow-600 dark:text-yellow-400",
                strength.label === "good" && "text-blue-600 dark:text-blue-400",
                strength.label === "strong" && "text-green-600 dark:text-green-400"
              )}
            >
              {strength.label}
            </span>
          </div>
          <div
            className="h-1.5 w-full rounded-full bg-muted overflow-hidden"
            role="progressbar"
            aria-valuenow={strength.score}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Password strength: ${strength.label}`}
          >
            <div
              className={cn(
                "h-full transition-all duration-300 ease-out rounded-full",
                strength.color
              )}
              style={{ width: `${strength.score}%` }}
            />
          </div>
        </div>
      )}

      {/* Requirements Checklist */}
      {showRequirements && (
        <ul className="space-y-1 text-xs" aria-label="Password requirements">
          {(Object.entries(requirements) as [keyof PasswordRequirements, boolean][]).map(
            ([key, met]) => (
              <li
                key={key}
                className={cn(
                  "flex items-center gap-1.5 transition-colors",
                  met ? "text-green-600 dark:text-green-400" : "text-muted-foreground"
                )}
              >
                {met ? (
                  <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                ) : (
                  <X className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {requirementLabels[key]}
                  <span className="sr-only">
                    {met ? " - requirement met" : " - requirement not met"}
                  </span>
                </span>
              </li>
            )
          )}
        </ul>
      )}
    </div>
  );
}

