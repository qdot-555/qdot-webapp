"use client";

import { useState, useEffect, useRef, useMemo, type ReactNode } from "react";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import {
  Building2,
  Mail,
  Shield,
  User,
  Eye,
  Clock,
  CheckCircle2,
  XCircle,
  PartyPopper,
  ArrowRight,
  LogIn,
  Sparkles,
  GitBranch,
  AlertCircle,
  UserCheck,
} from "lucide-react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/lib/use-hydrated";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { OrgChoiceList, orgChoiceConfirmLabel } from "@/components/invitations/OrgChoiceList";
import {
  fadeInUp,
  fadeInScale,
  successPulse,
  checkmarkPath,
  staggerContainer,
  staggerItem,
} from "@/lib/animations";
import {
  useInvitationDetails,
  useAcceptInvitation,
  useDeclineInvitation,
  InvitationApiError,
  type BranchAssignment,
  type CollaborationOrgOption,
} from "@/lib/hooks/useInvitations";
import { InviteShell, InviteStatusIcon } from "@/components/invitations/InviteShell";
import { SwitchAccountButton } from "@/components/invitations/SwitchAccountButton";
import { toast } from "sonner";
import { needsOrgChoice } from "@/lib/invitations/org-choice";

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
  viewer: { icon: Eye, label: "Viewer", color: "text-muted-foreground", bg: "bg-muted" },
  collaborator: { icon: UserCheck, label: "Collaborator", color: "text-amber-500", bg: "bg-amber-500/10" },
};

type ActionStatus = "pending" | "accepting" | "declining" | "success" | "declined" | "already_member";

// ============================================================================
// Sub-components
// ============================================================================

function ExpiryDisplay({ expiresAt }: { expiresAt?: string }) {
  const fallbackDate = useMemo(() => new Date(), []);
  const expiryDate = expiresAt ? new Date(expiresAt) : fallbackDate;

  return (
    <motion.div variants={staggerItem} className="flex items-center gap-2 text-sm text-muted-foreground">
      <Clock className="h-4 w-4 shrink-0" />
      <span>Expires {formatDistanceToNow(expiryDate, { addSuffix: true })}</span>
    </motion.div>
  );
}

function InvitationDetailsCard({
  organizationName,
  role,
  inviteEmail,
  expiresAt,
  branches,
  inviterName,
  taskTitle,
}: {
  organizationName?: string;
  role: keyof typeof roleConfig;
  inviteEmail?: string;
  expiresAt?: string;
  branches?: BranchAssignment[];
  inviterName?: string;
  taskTitle?: string | null;
}) {
  const roleInfo = roleConfig[role] || roleConfig.member;
  const RoleIcon = roleInfo.icon;

  return (
    <Card className="mb-6 overflow-hidden">
      <CardContent className="p-6">
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="space-y-4"
        >
          {taskTitle ? (
            <motion.div variants={staggerItem} className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10">
                <CheckCircle2 className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
              </div>
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">Collaborating on Task</p>
                <p className="font-semibold text-lg truncate">{taskTitle}</p>
              </div>
            </motion.div>
          ) : null}

          <motion.div variants={staggerItem} className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-blue-500/10">
              <Building2 className="h-6 w-6 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Workspace / Organization</p>
              <p className="font-semibold text-lg truncate">{organizationName}</p>
              {inviterName ? (
                <p className="text-xs text-muted-foreground mt-0.5">
                  Invited by {inviterName}
                </p>
              ) : null}
            </div>
          </motion.div>

          <motion.div variants={staggerItem} className="flex items-center gap-3">
            <div className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-lg", roleInfo.bg)}>
              <RoleIcon className={cn("h-6 w-6", roleInfo.color)} />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Your role</p>
              <p className="font-semibold">{roleInfo.label}</p>
            </div>
          </motion.div>

          {inviteEmail ? (
            <motion.div variants={staggerItem} className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-muted">
                <Mail className="h-6 w-6 text-muted-foreground" />
              </div>
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">Invitation sent to</p>
                <p className="font-semibold truncate">{inviteEmail}</p>
              </div>
            </motion.div>
          ) : null}

          {branches && branches.length > 0 ? (
            <motion.div variants={staggerItem} className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <GitBranch className="h-4 w-4" />
                <span>Branch access</span>
              </div>
              <div className="flex flex-wrap gap-1.5 pl-6">
                {branches.map((branch) => (
                  <Badge key={branch.id} variant="secondary" className="font-normal">
                    {branch.name}
                    {branch.isPrimary ? (
                      <span className="ml-1 text-[10px] uppercase text-primary">Primary</span>
                    ) : null}
                  </Badge>
                ))}
              </div>
            </motion.div>
          ) : null}

          <ExpiryDisplay expiresAt={expiresAt} />
        </motion.div>
      </CardContent>
    </Card>
  );
}

function LoadingState() {
  return (
    <InviteShell variant="scale" className="space-y-8 text-center">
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
    </InviteShell>
  );
}

function TerminalState({
  tone,
  icon,
  title,
  description,
  children,
}: {
  tone: "danger" | "warning" | "muted" | "success" | "primary";
  icon: ReactNode;
  title: string;
  description: ReactNode;
  children?: ReactNode;
}) {
  return (
    <InviteShell variant="up" className="text-center">
      <InviteStatusIcon icon={icon} tone={tone} />
      <h1 className="text-2xl font-bold mb-2">{title}</h1>
      <p className="text-muted-foreground mb-6">{description}</p>
      {children}
    </InviteShell>
  );
}

function buildAuthUrl(
  path: "login" | "signup",
  token: string,
  inviteEmail?: string
) {
  const returnUrl = `/invite/${token}`;
  const params = new URLSearchParams({
    redirect: returnUrl,
    invitation: "pending",
  });
  if (inviteEmail) params.set("email", inviteEmail);
  return `/${path}?${params.toString()}`;
}

// ============================================================================
// Main Component
// ============================================================================

interface InvitationHandlerProps {
  token: string;
}

export default function InvitationHandler({ token }: InvitationHandlerProps) {
  const router = useRouter();
  const [status, setStatus] = useState<ActionStatus>("pending");
  const [actionError, setActionError] = useState<string | null>(null);
  const [justAuthenticated, setJustAuthenticated] = useState(false);
  const [successOrg, setSuccessOrg] = useState<{
    name: string;
    workspaceId?: string | null;
    orgIdentifier?: string | null;
    redirectUrl?: string | null;
    /**
     * A collaborator invitation: connected, sent on as a request to an organization the user is
     * only a member of, or accepted and waiting for the user's own organization.
     */
    kind?: "member" | "collaborator" | "request_sent" | "awaiting_organization";
    /** Collaborator invitations: the user's organization it went to. */
    recipientName?: string | null;
  } | null>(null);
  const [orgPickerOpen, setOrgPickerOpen] = useState(false);
  const [pickerOrgsOverride, setPickerOrgsOverride] = useState<CollaborationOrgOption[] | null>(null);
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const hasShownWelcomeToast = useRef(false);

  const { data, isLoading, error, refetch, isFetching } = useInvitationDetails(token);
  const acceptInvitation = useAcceptInvitation();
  const declineInvitation = useDeclineInvitation();

  const invitation = data?.invitation;
  const viewer = data?.viewer;
  const organization = invitation?.organization;
  const inviter = invitation?.invitedBy;
  const role = (invitation?.role as keyof typeof roleConfig) || "member";
  const inviteEmail = invitation?.email;
  const inviteStatus = invitation?.status;
  const taskTitle = invitation?.taskTitle;
  const taskRedirectUrl = invitation?.redirectUrl;

  const isAuthenticated = viewer?.authenticated ?? false;
  const userEmail = viewer?.email ?? null;
  const emailMatches = viewer?.emailMatches ?? false;
  const alreadyMember = viewer?.alreadyMember ?? false;
  const orgOptions = pickerOrgsOverride ?? viewer?.collaborationOrgs ?? [];

  const openOrgPicker = (options: CollaborationOrgOption[]) => {
    setSelectedOrgId((current) =>
      current && options.some((o) => o.orgId === current) ? current : options[0]?.orgId ?? null
    );
    setOrgPickerOpen(true);
  };

  // Detect return from auth (sessionStorage flags set before login redirect). Read once
  // hydrated (the server can't see sessionStorage); the flags are cleared in the effect below.
  const hydrated = useHydrated();
  const [authReturnCheckedFor, setAuthReturnCheckedFor] = useState<string | null>(null);
  if (hydrated && authReturnCheckedFor !== token) {
    setAuthReturnCheckedFor(token);
    const returnFlag = sessionStorage.getItem(INVITATION_RETURN_KEY);
    const storedToken = sessionStorage.getItem(INVITATION_CONTEXT_KEY);
    if (returnFlag === "true" && storedToken === token) {
      setJustAuthenticated(true);
    }
  }

  useEffect(() => {
    if (!justAuthenticated) return;
    sessionStorage.removeItem(INVITATION_RETURN_KEY);
    sessionStorage.removeItem(INVITATION_CONTEXT_KEY);
  }, [justAuthenticated]);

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

  // If viewer is already a member, surface that state without requiring accept
  // (adjusted during render; converges because status leaves "pending")
  if (alreadyMember && status === "pending") {
    setStatus("already_member");
    setSuccessOrg({
      name: organization?.name || "the organization",
      workspaceId: invitation?.workspaceId ?? viewer?.workspaceId,
      orgIdentifier: viewer?.orgIdentifier ?? organization?.orgIdentifier,
      redirectUrl: taskRedirectUrl,
    });
  }

  const storeInviteContext = () => {
    sessionStorage.setItem(INVITATION_CONTEXT_KEY, token);
    sessionStorage.setItem(INVITATION_RETURN_KEY, "true");
  };

  const handleSignIn = () => {
    storeInviteContext();
    router.push(buildAuthUrl("login", token, inviteEmail));
  };

  const openOrganization = async (opts?: {
    workspaceId?: string | null;
    orgIdentifier?: string | null;
    redirectUrl?: string | null;
  }) => {
    const workspaceId =
      opts?.workspaceId ??
      successOrg?.workspaceId ??
      invitation?.workspaceId ??
      viewer?.workspaceId;
    const orgIdentifier =
      opts?.orgIdentifier ??
      successOrg?.orgIdentifier ??
      viewer?.orgIdentifier ??
      organization?.orgIdentifier;
    const redirectUrl =
      opts?.redirectUrl ??
      successOrg?.redirectUrl ??
      taskRedirectUrl;

    if (workspaceId) {
      try {
        await fetch(`/api/workspaces/${workspaceId}/switch`, { method: "POST" });
      } catch {
        // Navigation still proceeds
      }
    }

    if (redirectUrl) {
      window.location.href = redirectUrl;
      return;
    }

    if (orgIdentifier) {
      window.location.href = `/org/${orgIdentifier}`;
      return;
    }
    window.location.href = "/dashboard";
  };

  const handleOpenAlreadyMember = async () => {
    const targetWs =
      invitation?.workspaceId ??
      successOrg?.workspaceId ??
      viewer?.workspaceId;
    const targetUrl = taskRedirectUrl ?? successOrg?.redirectUrl;
    const targetOrgId =
      viewer?.orgIdentifier ?? organization?.orgIdentifier;

    if (token && inviteStatus === "pending") {
      try {
        const result = await acceptInvitation.mutateAsync(token);
        await openOrganization({
          workspaceId:
            result.workspaceId ||
            result.membership?.workspaceId ||
            targetWs,
          redirectUrl: result.redirectUrl || targetUrl,
          orgIdentifier:
            result.membership?.organization?.orgIdentifier || targetOrgId,
        });
        return;
      } catch {
        // Fall back to opening directly if accept was already completed
      }
    }
    await openOrganization({
      workspaceId: targetWs,
      redirectUrl: targetUrl,
      orgIdentifier: targetOrgId,
    });
  };

  const handleAccept = async (recipientOrgId?: string) => {
    if (status === "accepting" || status === "success" || status === "already_member") {
      return;
    }

    if (!isAuthenticated) {
      handleSignIn();
      return;
    }

    if (!emailMatches) {
      setActionError(
        `This invitation was sent to ${inviteEmail}. You are signed in as ${userEmail}. Switch accounts to accept.`
      );
      return;
    }

    // Collaboration invitation: several organizations, or only one they are a member of, so they
    // choose (with a single owned/administered one it connects straight away).
    if (role === "collaborator" && !recipientOrgId && needsOrgChoice(orgOptions)) {
      setActionError(null);
      openOrgPicker(orgOptions);
      return;
    }

    setStatus("accepting");
    setActionError(null);
    try {
      const result = await acceptInvitation.mutateAsync({ token, recipientOrgId });
      const targetRedirect = result.redirectUrl || taskRedirectUrl;
      setOrgPickerOpen(false);
      setSuccessOrg({
        name: result.membership?.organization?.name || organization?.name || "the organization",
        workspaceId: result.membership?.workspaceId ?? result.workspaceId,
        orgIdentifier:
          result.membership?.organization?.orgIdentifier || organization?.orgIdentifier,
        redirectUrl: targetRedirect,
        kind: result.awaitingOrganization
          ? "awaiting_organization"
          : result.requestSent
            ? "request_sent"
            : result.isCollaboratorLink
              ? "collaborator"
              : "member",
        recipientName: result.recipientOrganization?.name ?? null,
      });
      setStatus("success");
      sessionStorage.removeItem(INVITATION_CONTEXT_KEY);
      sessionStorage.removeItem(INVITATION_RETURN_KEY);
    } catch (err) {
      const apiErr = err instanceof InvitationApiError ? err : null;
      // Their organizations changed since the page loaded: choose again from the current list.
      if (apiErr?.code === "org_selection_required" || apiErr?.code === "invalid_recipient_org") {
        const fresh = (apiErr.data as { collaborationOrgs?: CollaborationOrgOption[] }).collaborationOrgs ?? [];
        setPickerOrgsOverride(fresh);
        setStatus("pending");
        if (fresh.length > 0) {
          openOrgPicker(fresh);
        } else {
          setOrgPickerOpen(false);
          setActionError("Your organizations changed. Please try accepting again.");
        }
        return;
      }
      if (apiErr?.code === "already_member") {
        const membership = apiErr.data.membership as
          | {
              organization?: { name?: string; orgIdentifier?: string };
              workspaceId?: string | null;
            }
          | undefined;
        setSuccessOrg({
          name: membership?.organization?.name || organization?.name || "the organization",
          workspaceId: membership?.workspaceId,
          orgIdentifier:
            membership?.organization?.orgIdentifier || organization?.orgIdentifier,
          redirectUrl: (apiErr.data as any)?.redirectUrl || taskRedirectUrl,
        });
        setStatus("already_member");
        return;
      }
      if (apiErr?.code === "email_mismatch") {
        setActionError(
          `This invitation was sent to ${inviteEmail}. You are signed in as ${userEmail}. Switch accounts to accept.`
        );
      } else {
        setActionError(apiErr?.message || (err instanceof Error ? err.message : "Failed to accept invitation"));
      }
      setStatus("pending");
    }
  };

  const handleDecline = async () => {
    if (!isAuthenticated) {
      handleSignIn();
      return;
    }

    if (!emailMatches) {
      setActionError(
        `This invitation was sent to ${inviteEmail}. You are signed in as ${userEmail}. Switch accounts to decline.`
      );
      return;
    }

    setStatus("declining");
    setActionError(null);
    try {
      await declineInvitation.mutateAsync(token);
      setStatus("declined");
      sessionStorage.removeItem(INVITATION_CONTEXT_KEY);
      sessionStorage.removeItem(INVITATION_RETURN_KEY);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to decline invitation");
      setStatus("pending");
    }
  };

  // ---- Terminal / loading states ----

  if (isLoading || (isFetching && !data)) {
    return <LoadingState />;
  }

  // Hard errors without invitation payload (invalid token format, not found)
  if (error && !invitation) {
    const message =
      error instanceof InvitationApiError
        ? error.message
        : error.message || "This invitation link is invalid or has already been used.";
    return (
      <TerminalState
        tone="danger"
        icon={<XCircle className="h-8 w-8" />}
        title="Invalid invitation"
        description={message}
      >
        <div className="flex flex-col gap-3">
          <Button variant="outline" onClick={() => refetch()}>
            Try again
          </Button>
          <Button asChild>
            <Link href="/login">
              <LogIn className="mr-2 h-4 w-4" />
              Go to login
            </Link>
          </Button>
        </div>
      </TerminalState>
    );
  }

  if (status === "success" && successOrg?.kind === "request_sent") {
    return (
      <TerminalState
        tone="success"
        icon={<CheckCircle2 className="h-8 w-8" />}
        title="Sent to your organization"
        description={
          <>
            The invitation from <span className="font-medium text-foreground">{successOrg.name}</span> went to{" "}
            <span className="font-medium text-foreground">{successOrg.recipientName || "your organization"}</span>. Its
            owners or admins will accept or decline it, and you&apos;ll be notified of their answer.
          </>
        }
      >
        <Button size="lg" className="w-full" onClick={() => router.push("/dashboard")}>
          Go to dashboard
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </TerminalState>
    );
  }

  if (status === "success" && successOrg?.kind === "awaiting_organization") {
    return (
      <TerminalState
        tone="success"
        icon={<CheckCircle2 className="h-8 w-8" />}
        title="Invitation accepted"
        description={
          <>
            Collaboration happens between organizations. Create your organization and it connects with{" "}
            <span className="font-medium text-foreground">{successOrg.name}</span> straight away.
          </>
        }
      >
        <Button size="lg" className="w-full" onClick={() => router.push("/dashboard")}>
          Go to dashboard to create it
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </TerminalState>
    );
  }

  if (status === "success" && successOrg) {
    const isCollaboration = successOrg.kind === "collaborator";
    return (
      <InviteShell variant="scale" className="text-center">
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
        <PartyPopper className="h-8 w-8 text-amber-500 mx-auto mb-3" />
        <h1 className="text-2xl font-bold mb-2">{isCollaboration ? "You're connected!" : "Welcome to the team!"}</h1>
        <p className="text-muted-foreground mb-8">
          {isCollaboration ? (
            <>
              {successOrg.recipientName ? (
                <>
                  <span className="font-medium text-foreground">{successOrg.recipientName}</span> and{" "}
                </>
              ) : (
                "Your organization and "
              )}
              <span className="font-medium text-foreground">{successOrg.name}</span> are now collaborators.
              {" "}Tasks they share with you appear under Collaborators in your workspace menu.
            </>
          ) : (
            <>
              You&apos;ve successfully joined{" "}
              <span className="font-medium text-foreground">{successOrg.name}</span>.
              {successOrg.redirectUrl
                ? " You can now start collaborating on your assigned task."
                : " You can now access the organization's workspaces and collaborate with your team."}
            </>
          )}
        </p>
        <Button size="lg" className="w-full" onClick={() => openOrganization()}>
          {isCollaboration
            ? "Open your organization"
            : successOrg.redirectUrl
              ? `Open Task in ${successOrg.name}`
              : `Open ${successOrg.name}`}
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </InviteShell>
    );
  }

  if (status === "already_member" && successOrg) {
    return (
      <TerminalState
        tone="success"
        icon={<UserCheck className="h-8 w-8" />}
        title="You're already a member"
        description={
          <>
            You already have access to{" "}
            <span className="font-medium text-foreground">{successOrg.name}</span>.
          </>
        }
      >
        <Button
          size="lg"
          className="w-full"
          onClick={handleOpenAlreadyMember}
          loading={acceptInvitation.isPending}
          loadingText="Opening…"
        >
          {successOrg.redirectUrl ? `Open Task in ${successOrg.name}` : `Open ${successOrg.name}`}
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </TerminalState>
    );
  }

  if (status === "declined") {
    return (
      <TerminalState
        tone="muted"
        icon={<XCircle className="h-8 w-8" />}
        title="Invitation declined"
        description={
          <>
            You&apos;ve declined the invitation {role === "collaborator" ? "to collaborate with" : "to join"}{" "}
            {organization?.name || "the organization"}.
          </>
        }
      >
        <Button asChild>
          <Link href="/dashboard">Go to dashboard</Link>
        </Button>
      </TerminalState>
    );
  }

  // Non-pending invitation statuses from API (410 with payload)
  if (inviteStatus && inviteStatus !== "pending") {
    if (inviteStatus === "expired") {
      return (
        <TerminalState
          tone="warning"
          icon={<Clock className="h-8 w-8" />}
          title="Invitation expired"
          description={
            <>
              This invitation to join{" "}
              <span className="font-medium text-foreground">
                {organization?.name || "the organization"}
              </span>{" "}
              has expired. Ask the organization admin to send a new invitation.
            </>
          }
        >
          <Button asChild>
            <Link href={isAuthenticated ? "/dashboard" : "/login"}>
              {isAuthenticated ? "Go to dashboard" : "Go to login"}
            </Link>
          </Button>
        </TerminalState>
      );
    }

    if (inviteStatus === "accepted") {
      return (
        <TerminalState
          tone="success"
          icon={<CheckCircle2 className="h-8 w-8" />}
          title="Invitation already accepted"
          description={
            <>
              This invitation to join{" "}
              <span className="font-medium text-foreground">
                {organization?.name || "the organization"}
              </span>{" "}
              has already been used.
            </>
          }
        >
          {isAuthenticated && taskRedirectUrl ? (
            <Button
              size="lg"
              className="w-full"
              onClick={() =>
                openOrganization({
                  workspaceId: invitation?.workspaceId,
                  redirectUrl: taskRedirectUrl,
                })
              }
            >
              {taskTitle ? `Open Task: ${taskTitle}` : "Open Task"}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          ) : (
            <Button asChild>
              <Link href={isAuthenticated ? "/dashboard" : "/login"}>
                {isAuthenticated ? "Go to dashboard" : "Go to login"}
              </Link>
            </Button>
          )}
        </TerminalState>
      );
    }

    if (inviteStatus === "declined") {
      return (
        <TerminalState
          tone="muted"
          icon={<XCircle className="h-8 w-8" />}
          title="Invitation was declined"
          description="This invitation has already been declined and can no longer be used."
        >
          <Button asChild>
            <Link href={isAuthenticated ? "/dashboard" : "/login"}>
              {isAuthenticated ? "Go to dashboard" : "Go to login"}
            </Link>
          </Button>
        </TerminalState>
      );
    }

    return (
      <TerminalState
        tone="danger"
        icon={<XCircle className="h-8 w-8" />}
        title="Invitation no longer valid"
        description="This invitation has been revoked or is no longer available."
      >
        <Button asChild>
          <Link href={isAuthenticated ? "/dashboard" : "/login"}>
            {isAuthenticated ? "Go to dashboard" : "Go to login"}
          </Link>
        </Button>
      </TerminalState>
    );
  }

  // Pending invitation — main interactive card
  const showWrongAccount = isAuthenticated && !emailMatches;
  const showReadyActions = isAuthenticated && emailMatches;

  return (
    <InviteShell>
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
          {inviter?.displayName || "Someone"} has invited you to{" "}
          {taskTitle ? (
            <>
              collaborate on <span className="font-semibold text-foreground">&quot;{taskTitle}&quot;</span> in{" "}
              <span className="font-semibold text-foreground">{organization?.name}</span>
            </>
          ) : role === "collaborator" ? (
            <>
              collaborate with your organization on behalf of{" "}
              <span className="font-semibold text-foreground">{organization?.name}</span>
            </>
          ) : (
            "join their team"
          )}
        </p>
      </div>

      <InvitationDetailsCard
        organizationName={organization?.name}
        role={role}
        inviteEmail={inviteEmail}
        expiresAt={invitation?.expiresAt}
        branches={invitation?.branches}
        inviterName={inviter?.displayName || undefined}
        taskTitle={taskTitle}
      />

      {justAuthenticated && showReadyActions ? (
        <Alert className="mb-4 border-green-200 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-900/20 dark:text-green-200">
          <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />
          <AlertTitle>You&apos;re signed in</AlertTitle>
          <AlertDescription>
            Click below to accept the invitation to {organization?.name}.
          </AlertDescription>
        </Alert>
      ) : null}

      {showWrongAccount ? (
        <Alert variant="destructive" className="mb-4">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Wrong account</AlertTitle>
          <AlertDescription>
            This invitation was sent to{" "}
            <span className="font-medium">{inviteEmail}</span>. You are signed in as{" "}
            <span className="font-medium">{userEmail}</span>. Switch accounts to accept
            or decline.
          </AlertDescription>
        </Alert>
      ) : null}

      {actionError ? (
        <Alert variant="destructive" className="mb-4">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Something went wrong</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        className="space-y-3"
      >
        {viewer === undefined ? (
          <motion.div variants={staggerItem}>
            <Button size="lg" className="w-full" loading loadingText="Checking…">
              Checking…
            </Button>
          </motion.div>
        ) : showWrongAccount ? (
          <>
            <motion.div variants={staggerItem}>
              <SwitchAccountButton
                className="w-full"
                loginHref={buildAuthUrl("login", token, inviteEmail)}
                onBeforeSwitch={storeInviteContext}
              />
            </motion.div>
            <motion.div variants={staggerItem}>
              <Button size="lg" variant="outline" className="w-full" asChild>
                <Link href="/dashboard">Stay signed in</Link>
              </Button>
            </motion.div>
          </>
        ) : showReadyActions && orgPickerOpen ? (
          <motion.div variants={staggerItem} className="space-y-3 text-left">
            <p className="text-sm font-medium">
              Which of your organizations should collaborate with {organization?.name || "this organization"}?
            </p>
            <OrgChoiceList
              options={orgOptions}
              value={selectedOrgId}
              onChange={setSelectedOrgId}
              idPrefix="invite-org"
              disabled={status === "accepting"}
            />
            <Button
              size="lg"
              className="w-full"
              onClick={() => selectedOrgId && handleAccept(selectedOrgId)}
              disabled={!selectedOrgId || status === "accepting"}
              loading={status === "accepting"}
              loadingText="Accepting…"
            >
              <CheckCircle2 className="mr-2 h-4 w-4" />
              {orgChoiceConfirmLabel(orgOptions, selectedOrgId)}
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="w-full"
              onClick={() => setOrgPickerOpen(false)}
              disabled={status === "accepting"}
            >
              Back
            </Button>
          </motion.div>
        ) : showReadyActions ? (
          <>
            <motion.div variants={staggerItem}>
              <Button
                size="lg"
                className={cn("w-full", justAuthenticated && "animate-pulse")}
                onClick={() => handleAccept()}
                disabled={status === "accepting" || status === "declining"}
                loading={status === "accepting"}
                loadingText="Accepting…"
              >
                <CheckCircle2 className="mr-2 h-4 w-4" />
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
                loading={status === "declining"}
                loadingText="Declining…"
              >
                Decline
              </Button>
            </motion.div>
            {userEmail ? (
              <motion.div variants={staggerItem}>
                <p className="text-center text-xs text-muted-foreground">
                  Signed in as <span className="font-medium">{userEmail}</span>
                </p>
              </motion.div>
            ) : null}
          </>
        ) : (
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
                  href={buildAuthUrl("signup", token, inviteEmail)}
                  onClick={storeInviteContext}
                  className="font-medium text-primary hover:underline"
                >
                  Sign up
                </Link>
              </p>
            </motion.div>
          </>
        )}
      </motion.div>

      <p className="text-center text-xs text-muted-foreground mt-6">
        {role === "collaborator"
          ? "By accepting, your organization and this one become collaborators. Neither joins the other's workspace; only the tasks you share are visible."
          : "By accepting, you agree to join this organization and access its workspaces."}
      </p>
    </InviteShell>
  );
}
