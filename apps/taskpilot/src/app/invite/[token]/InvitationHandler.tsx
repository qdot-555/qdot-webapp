"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  Mail,
  Shield,
  User,
  Eye,
  Clock,
  AlertCircle,
  CheckCircle2,
  XCircle,
  PartyPopper,
  ArrowRight,
  LogIn,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  fadeInUp,
  fadeInScale,
  successPulse,
  checkmarkPath,
  pageTransition,
  staggerContainer,
  staggerItem,
} from "@/lib/animations";
import {
  useInvitationDetails,
  useAcceptInvitation,
  useDeclineInvitation,
} from "@/lib/hooks/useInvitations";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { toast } from "sonner";

// ============================================================================
// Invitation Context Storage Keys
// ============================================================================

const INVITATION_CONTEXT_KEY = "pending_invitation_token";
const INVITATION_RETURN_KEY = "invitation_return_from_auth";

// ============================================================================
// Constants
// ============================================================================

const roleConfig = {
  admin: { icon: Shield, label: "Admin", color: "text-blue-500", bg: "bg-blue-500/10" },
  member: { icon: User, label: "Member", color: "text-green-500", bg: "bg-green-500/10" },
  viewer: { icon: Eye, label: "Viewer", color: "text-gray-500", bg: "bg-gray-500/10" },
};

// ============================================================================
// Sub-components
// ============================================================================

function ExpiryDisplay({ expiresAt }: { expiresAt?: string }) {
  const fallbackDate = useMemo(() => new Date(), []);
  const expiryDate = expiresAt ? new Date(expiresAt) : fallbackDate;

  return (
    <motion.div variants={staggerItem} className="flex items-center gap-2 text-sm text-muted-foreground">
      <Clock className="h-4 w-4" />
      <span>
        Expires {formatDistanceToNow(expiryDate, { addSuffix: true })}
      </span>
    </motion.div>
  );
}

function LoadingState() {
  return (
    <motion.div
      variants={fadeInScale}
      initial="hidden"
      animate="visible"
      className="w-full max-w-md space-y-8 text-center"
    >
      <div className="flex flex-col items-center gap-4">
        <Skeleton className="h-16 w-16 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-8 w-48 mx-auto" />
          <Skeleton className="h-4 w-64 mx-auto" />
        </div>
      </div>
      <Skeleton className="h-32 w-full rounded-xl" />
      <div className="space-y-3">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    </motion.div>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="visible"
      className="w-full max-w-md text-center"
    >
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10 mx-auto">
        <XCircle className="h-8 w-8 text-destructive" />
      </div>
      <h1 className="text-2xl font-bold mb-2">Invalid Invitation</h1>
      <p className="text-muted-foreground mb-6">{message}</p>
      <div className="flex flex-col gap-3">
        {onRetry && (
          <Button variant="outline" onClick={onRetry}>
            Try again
          </Button>
        )}
        <Button asChild>
          <Link href="/login">
            <LogIn className="mr-2 h-4 w-4" />
            Go to login
          </Link>
        </Button>
      </div>
    </motion.div>
  );
}

function ExpiredState({ organizationName }: { organizationName: string }) {
  return (
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="visible"
      className="w-full max-w-md text-center"
    >
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/30 mx-auto">
        <Clock className="h-8 w-8 text-amber-600 dark:text-amber-400" />
      </div>
      <h1 className="text-2xl font-bold mb-2">Invitation Expired</h1>
      <p className="text-muted-foreground mb-6">
        This invitation to join <span className="font-medium text-foreground">{organizationName}</span> has expired.
        Please ask the organization admin to send a new invitation.
      </p>
      <Button asChild>
        <Link href="/dashboard">Go to dashboard</Link>
      </Button>
    </motion.div>
  );
}

function SuccessState({ organizationName }: { organizationName: string }) {
  const router = useRouter();

  return (
    <motion.div
      variants={fadeInScale}
      initial="hidden"
      animate="visible"
      className="w-full max-w-md text-center"
    >
      {/* Success Animation */}
      <motion.div
        variants={successPulse}
        initial="hidden"
        animate="visible"
        className="mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30 mx-auto"
      >
        <motion.svg
          viewBox="0 0 24 24"
          className="h-10 w-10 text-green-600 dark:text-green-400"
          fill="none"
          stroke="currentColor"
          strokeWidth={3}
        >
          <motion.path
            variants={checkmarkPath}
            initial="hidden"
            animate="visible"
            d="M5 13l4 4L19 7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </motion.svg>
      </motion.div>

      <motion.div variants={fadeInUp} initial="hidden" animate="visible">
        <PartyPopper className="h-8 w-8 text-amber-500 mx-auto mb-3" />
        <h1 className="text-2xl font-bold mb-2">Welcome to the team!</h1>
        <p className="text-muted-foreground mb-8">
          You&apos;ve successfully joined <span className="font-medium text-foreground">{organizationName}</span>.
          You can now access the organization&apos;s workspaces and collaborate with your team.
        </p>
      </motion.div>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        className="space-y-3"
      >
        <motion.div variants={staggerItem}>
          <Button size="lg" className="w-full" onClick={() => router.push("/dashboard")}>
            Go to dashboard
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

interface InvitationHandlerProps {
  token: string;
}

export default function InvitationHandler({ token }: InvitationHandlerProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<"pending" | "accepting" | "declining" | "success" | "declined">("pending");
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null); // null = checking
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [justAuthenticated, setJustAuthenticated] = useState(false);
  const hasShownWelcomeToast = useRef(false);

  const { data, isLoading, error, refetch } = useInvitationDetails(token);
  const acceptInvitation = useAcceptInvitation();
  const declineInvitation = useDeclineInvitation();

  const invitation = data?.invitation;
  const organization = invitation?.organization;
  const inviter = invitation?.invitedBy;
  const role = invitation?.role as keyof typeof roleConfig;
  const roleInfo = roleConfig[role] || roleConfig.member;
  const RoleIcon = roleInfo.icon;

  const isExpired = invitation?.expiresAt
    ? new Date(invitation.expiresAt) < new Date()
    : false;

  // Check authentication status on mount and detect return from auth
  useEffect(() => {
    async function checkAuth() {
      try {
        const supabase = createSupabaseBrowser();
        const { data: { user } } = await supabase.auth.getUser();
        const wasAuthenticated = !!user;
        setIsAuthenticated(wasAuthenticated);
        setUserEmail(user?.email || null);

        // Check if user just returned from authentication
        // This happens when they were redirected back from login/signup
        if (wasAuthenticated) {
          const returnFlag = sessionStorage.getItem(INVITATION_RETURN_KEY);
          const storedToken = sessionStorage.getItem(INVITATION_CONTEXT_KEY);

          if (returnFlag === "true" && storedToken === token) {
            setJustAuthenticated(true);
            // Clear the flags
            sessionStorage.removeItem(INVITATION_RETURN_KEY);
            sessionStorage.removeItem(INVITATION_CONTEXT_KEY);
          }
        }
      } catch {
        setIsAuthenticated(false);
      }
    }
    checkAuth();
  }, [token]);

  // Show welcome toast after authentication (only once, and after we have org name)
  useEffect(() => {
    if (justAuthenticated && organization?.name && !hasShownWelcomeToast.current) {
      hasShownWelcomeToast.current = true;
      toast.success(
        `Welcome back! You can now accept your invitation to join ${organization.name}.`,
        {
          duration: 5000,
          icon: <Sparkles className="h-4 w-4 text-yellow-500" />,
        }
      );
    }
  }, [justAuthenticated, organization?.name]);

  const handleAccept = async () => {
    // Prevent double-clicks or processing if already accepting
    if (status === "accepting" || status === "success") {
      console.log("[InvitationHandler] Accept blocked - already processing:", status);
      return;
    }

    // If not authenticated, store context and redirect to login
    if (!isAuthenticated) {
      // Store invitation context before redirecting
      sessionStorage.setItem(INVITATION_CONTEXT_KEY, token);
      sessionStorage.setItem(INVITATION_RETURN_KEY, "true");

      const returnUrl = `/invite/${token}`;
      router.push(`/login?redirect=${encodeURIComponent(returnUrl)}&invitation=pending`);
      return;
    }

    console.log("[InvitationHandler] Accepting invitation:", token);
    setStatus("accepting");
    try {
      await acceptInvitation.mutateAsync(token);
      console.log("[InvitationHandler] Invitation accepted successfully");
      setStatus("success");
      // Clear any remaining context
      sessionStorage.removeItem(INVITATION_CONTEXT_KEY);
      sessionStorage.removeItem(INVITATION_RETURN_KEY);
    } catch (err) {
      console.error("[InvitationHandler] Failed to accept invitation:", err);
      setStatus("pending");
    }
  };

  const handleDecline = async () => {
    // If not authenticated, store context and redirect to login
    if (!isAuthenticated) {
      // Store invitation context before redirecting
      sessionStorage.setItem(INVITATION_CONTEXT_KEY, token);
      sessionStorage.setItem(INVITATION_RETURN_KEY, "true");

      const returnUrl = `/invite/${token}`;
      router.push(`/login?redirect=${encodeURIComponent(returnUrl)}&invitation=pending`);
      return;
    }

    setStatus("declining");
    try {
      await declineInvitation.mutateAsync(token);
      setStatus("declined");
      // Clear any remaining context
      sessionStorage.removeItem(INVITATION_CONTEXT_KEY);
      sessionStorage.removeItem(INVITATION_RETURN_KEY);
    } catch {
      setStatus("pending");
    }
  };

  // Helper to redirect to login with context
  const handleSignIn = () => {
    // Store invitation context before redirecting
    sessionStorage.setItem(INVITATION_CONTEXT_KEY, token);
    sessionStorage.setItem(INVITATION_RETURN_KEY, "true");

    const returnUrl = `/invite/${token}`;
    router.push(`/login?redirect=${encodeURIComponent(returnUrl)}&invitation=pending`);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-muted/30 p-4">
      <AnimatePresence mode="wait">
        {/* Check success/declined FIRST - these should take precedence over query errors */}
        {status === "success" ? (
          <SuccessState key="success" organizationName={organization?.name || "the organization"} />
        ) : status === "declined" ? (
          <motion.div
            key="declined"
            variants={fadeInUp}
            initial="hidden"
            animate="visible"
            className="w-full max-w-md text-center"
          >
            <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-muted mx-auto">
              <XCircle className="h-8 w-8 text-muted-foreground" />
            </div>
            <h1 className="text-2xl font-bold mb-2">Invitation Declined</h1>
            <p className="text-muted-foreground mb-6">
              You&apos;ve declined the invitation to join {organization?.name}.
            </p>
            <Button asChild>
              <Link href="/dashboard">Go to dashboard</Link>
            </Button>
          </motion.div>
        ) : isLoading ? (
          <LoadingState key="loading" />
        ) : error ? (
          <ErrorState
            key="error"
            message={error.message || "This invitation link is invalid or has already been used."}
            onRetry={() => refetch()}
          />
        ) : isExpired ? (
          <ExpiredState key="expired" organizationName={organization?.name || "the organization"} />
        ) : (
          <motion.div
            key="invitation"
            variants={pageTransition}
            initial="hidden"
            animate="visible"
            className="w-full max-w-md"
          >
            {/* Header */}
            <div className="text-center mb-8">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", stiffness: 400, damping: 25 }}
                className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 mx-auto"
              >
                <Mail className="h-8 w-8 text-primary" />
              </motion.div>
              <h1 className="text-2xl font-bold mb-2">You&apos;re invited!</h1>
              <p className="text-muted-foreground">
                {inviter?.displayName || "Someone"} has invited you to join their team
              </p>
            </div>

            {/* Invitation Card */}
            <Card className="mb-6 overflow-hidden">
              <CardContent className="p-6">
                <motion.div
                  variants={staggerContainer}
                  initial="hidden"
                  animate="visible"
                  className="space-y-4"
                >
                  {/* Organization */}
                  <motion.div variants={staggerItem} className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-blue-500/10">
                      <Building2 className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Organization</p>
                      <p className="font-semibold text-lg">{organization?.name}</p>
                    </div>
                  </motion.div>

                  {/* Role */}
                  <motion.div variants={staggerItem} className="flex items-center gap-3">
                    <div className={cn("flex h-12 w-12 items-center justify-center rounded-lg", roleInfo.bg)}>
                      <RoleIcon className={cn("h-6 w-6", roleInfo.color)} />
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Your role</p>
                      <p className="font-semibold">{roleInfo.label}</p>
                    </div>
                  </motion.div>

                  {/* Expiry */}
                  <ExpiryDisplay expiresAt={invitation?.expiresAt} />
                </motion.div>
              </CardContent>
            </Card>

            {/* Just authenticated banner */}
            {justAuthenticated && isAuthenticated && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-4 rounded-lg p-3 bg-green-50 border border-green-200 text-green-800 dark:bg-green-900/20 dark:border-green-800 dark:text-green-200"
              >
                <div className="flex items-center gap-2 justify-center">
                  <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />
                  <p className="text-sm font-medium">
                    You&apos;re signed in! Click below to accept the invitation.
                  </p>
                </div>
              </motion.div>
            )}

            {/* Actions */}
            <motion.div
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              className="space-y-3"
            >
              {/* Show authentication status message */}
              {isAuthenticated === null ? (
                // Still checking auth status
                <motion.div variants={staggerItem}>
                  <Button size="lg" className="w-full" disabled>
                    <LoadingSpinner size="sm" className="mr-2" />
                    Checking...
                  </Button>
                </motion.div>
              ) : isAuthenticated ? (
                // User is authenticated - show accept/decline buttons
                <>
                  <motion.div variants={staggerItem}>
                    <Button
                      size="lg"
                      className={cn(
                        "w-full",
                        justAuthenticated && "animate-pulse"
                      )}
                      onClick={handleAccept}
                      disabled={status === "accepting" || status === "declining"}
                    >
                      {status === "accepting" ? (
                        <LoadingSpinner size="sm" className="mr-2" />
                      ) : (
                        <CheckCircle2 className="mr-2 h-4 w-4" />
                      )}
                      Accept invitation
                    </Button>
                  </motion.div>
                  <motion.div variants={staggerItem}>
                    <Button
                      size="lg"
                      variant="outline"
                      className="w-full"
                      onClick={handleDecline}
                      disabled={status === "accepting" || status === "declining"}
                    >
                      {status === "declining" && <LoadingSpinner size="sm" className="mr-2" />}
                      Decline
                    </Button>
                  </motion.div>
                  {userEmail && (
                    <motion.div variants={staggerItem}>
                      <p className="text-center text-xs text-muted-foreground">
                        Signed in as <span className="font-medium">{userEmail}</span>
                      </p>
                    </motion.div>
                  )}
                </>
              ) : (
                // User is not authenticated - show sign in button
                <>
                  <motion.div variants={staggerItem}>
                    <Button size="lg" className="w-full" onClick={handleSignIn}>
                      <LogIn className="mr-2 h-4 w-4" />
                      Sign in to accept
                    </Button>
                  </motion.div>
                  <motion.div variants={staggerItem}>
                    <p className="text-center text-sm text-muted-foreground">
                      Don&apos;t have an account?{" "}
                      <Link
                        href={`/signup?redirect=${encodeURIComponent(`/invite/${token}`)}&invitation=pending`}
                        className="font-medium text-primary hover:underline"
                      >
                        Sign up
                      </Link>
                    </p>
                  </motion.div>
                </>
              )}
            </motion.div>

            {/* Footer */}
            <p className="text-center text-xs text-muted-foreground mt-6">
              By accepting, you agree to join this organization and access its workspaces.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

