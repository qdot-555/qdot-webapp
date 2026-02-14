/**
 * Custom hook for checking email availability with debouncing
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { validateEmail } from "@/lib/validations/form-validation";

interface UseEmailAvailabilityOptions {
  /** Debounce delay in milliseconds (default: 500) */
  debounceMs?: number;
  /** Callback when email is taken */
  onEmailTaken?: () => void;
  /** Callback when email is available */
  onEmailAvailable?: () => void;
}

interface UseEmailAvailabilityReturn {
  /** Whether the email is being checked */
  isChecking: boolean;
  /** Whether the email exists (is taken) */
  emailExists: boolean | null;
  /** Error message if check failed */
  error: string | null;
  /** Manually trigger a check */
  checkEmail: (email: string) => Promise<void>;
  /** Reset the state */
  reset: () => void;
}

export function useEmailAvailability({
  debounceMs = 500,
  onEmailTaken,
  onEmailAvailable,
}: UseEmailAvailabilityOptions = {}): UseEmailAvailabilityReturn {
  const [isChecking, setIsChecking] = useState(false);
  const [emailExists, setEmailExists] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const checkEmail = useCallback(
    async (email: string) => {
      // Clear any pending debounce
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }

      // Cancel any in-flight request
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      // Validate email format first
      const validation = validateEmail(email);
      if (!validation.valid) {
        setEmailExists(null);
        setError(null);
        return;
      }

      // Debounce the API call
      debounceRef.current = setTimeout(async () => {
        setIsChecking(true);
        setError(null);

        abortControllerRef.current = new AbortController();

        try {
          const response = await fetch(
            `/api/auth/check-email?email=${encodeURIComponent(email)}`,
            { signal: abortControllerRef.current.signal }
          );

          const data = await response.json();

          if (data.ok) {
            setEmailExists(data.exists);
            if (data.exists) {
              onEmailTaken?.();
            } else {
              onEmailAvailable?.();
            }
          } else {
            setError(data.error || "Failed to check email");
          }
        } catch (err) {
          // Ignore abort errors
          if (err instanceof Error && err.name === "AbortError") {
            return;
          }
          setError("Network error. Please try again.");
        } finally {
          setIsChecking(false);
        }
      }, debounceMs);
    },
    [debounceMs, onEmailTaken, onEmailAvailable]
  );

  const reset = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setIsChecking(false);
    setEmailExists(null);
    setError(null);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return {
    isChecking,
    emailExists,
    error,
    checkEmail,
    reset,
  };
}

