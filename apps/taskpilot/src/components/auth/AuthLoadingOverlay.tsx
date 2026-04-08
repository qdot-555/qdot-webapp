"use client";

import { motion, AnimatePresence } from "framer-motion";
import { LayoutGrid } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

// ============================================================================
// Types
// ============================================================================

export type AuthLoadingStep = 
  | "authenticating"
  | "loading-profile"
  | "loading-workspace"
  | "redirecting";

interface AuthLoadingOverlayProps {
  /** Whether the overlay is visible */
  isVisible: boolean;
  /** Current step in the loading process */
  step?: AuthLoadingStep;
  /** Custom message to display (overrides default step message) */
  message?: string;
}

// ============================================================================
// Step Messages
// ============================================================================

const stepMessages: Record<AuthLoadingStep, string> = {
  authenticating: "Verifying your credentials...",
  "loading-profile": "Loading your profile...",
  "loading-workspace": "Setting up your workspace...",
  redirecting: "Taking you to your dashboard...",
};

// ============================================================================
// Component
// ============================================================================

/**
 * Full-screen loading overlay displayed during authentication transitions.
 * Shows a professional loading state with spinner, app branding, and status message.
 */
export default function AuthLoadingOverlay({
  isVisible,
  step = "authenticating",
  message,
}: AuthLoadingOverlayProps) {
  const displayMessage = message || stepMessages[step];

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-background"
          role="alert"
          aria-live="polite"
          aria-busy="true"
        >
          {/* Background gradient */}
          <div className="absolute inset-0 bg-gradient-to-br from-background via-background to-muted/30" />

          {/* Content */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.3 }}
            className="relative z-10 flex flex-col items-center gap-6 text-center px-4"
          >
            {/* App Logo/Branding */}
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
                <LayoutGrid className="h-6 w-6 text-primary" />
              </div>
              <span className="text-2xl font-semibold">
                {process.env.NEXT_PUBLIC_APP_NAME || "TaskPilot"}
              </span>
            </div>

            {/* Loading Spinner */}
            <div className="relative">
              <div className="h-16 w-16 rounded-full border-4 border-muted" />
              <motion.div
                className="absolute inset-0 h-16 w-16 rounded-full border-4 border-transparent border-t-primary"
                animate={{ rotate: 360 }}
                transition={{
                  duration: 1,
                  repeat: Infinity,
                  ease: "linear",
                }}
              />
              <div className="absolute inset-0 flex items-center justify-center">
                <LoadingSpinner size="md" className="text-primary" />
              </div>
            </div>

            {/* Status Message */}
            <motion.div
              key={displayMessage}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="space-y-2"
            >
              <p className="text-lg font-medium text-foreground">
                {displayMessage}
              </p>
              <p className="text-sm text-muted-foreground">
                Please wait a moment...
              </p>
            </motion.div>

            {/* Progress Dots */}
            <div className="flex gap-1.5">
              {[0, 1, 2].map((i) => (
                <motion.div
                  key={i}
                  className="h-2 w-2 rounded-full bg-primary/40"
                  animate={{
                    scale: [1, 1.3, 1],
                    opacity: [0.4, 1, 0.4],
                  }}
                  transition={{
                    duration: 1.2,
                    repeat: Infinity,
                    delay: i * 0.2,
                  }}
                />
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

