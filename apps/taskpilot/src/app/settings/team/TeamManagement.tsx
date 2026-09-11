"use client";

import { useState, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users, Mail, Settings, Building2, AlertCircle, CheckCircle2, ArrowRight, ArrowLeft } from "lucide-react";
import { useWorkspaces, useOrganizationMembers } from "@/lib/hooks/useWorkspaces";
import { useOrganizationInvitations } from "@/lib/hooks/useInvitations";
import { cn } from "@/lib/utils";
import { fadeInUp, pageTransition } from "@/lib/animations";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import Link from "next/link";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import MembersTab from "./MembersTab";
import InvitationsTab from "./InvitationsTab";
import OrgSettingsTab from "./OrgSettingsTab";
import CreateOrganizationDialog from "@/components/workspace/CreateOrganizationDialog";

// ============================================================================
// Empty/Error States
// ============================================================================

function NoOrganization({ onCreateOrg }: { onCreateOrg: () => void }) {
  return (
    <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-6 py-12 text-center sm:px-10">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Building2 className="h-6 w-6 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold mb-2">No Organization Found</h3>
      <p className="text-muted-foreground mb-6 mx-auto max-w-sm text-sm">
        You need to be part of an organization to manage team members.
        Create an organization or join one through an invitation.
      </p>
      <Button onClick={onCreateOrg}>
        <Building2 className="mr-2 h-4 w-4" />
        Create Organization
      </Button>
    </div>
  );
}

function PersonalWorkspaceMessage({
  onCreateOrg,
  hasOrganization
}: {
  onCreateOrg: () => void;
  hasOrganization: boolean;
}) {
  return (
    <div className="rounded-xl border border-dashed border-amber-300/60 bg-amber-50/50 px-6 py-12 text-center dark:border-amber-500/30 dark:bg-amber-950/10 sm:px-10">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/30">
        <AlertCircle className="h-6 w-6 text-amber-600 dark:text-amber-400" />
      </div>
      <h3 className="text-lg font-semibold mb-2">Personal Workspace Selected</h3>
      <p className="text-muted-foreground mb-6 mx-auto max-w-sm text-sm">
        Team management is available for organization workspaces.
        {hasOrganization
          ? " Switch to your organization workspace using the workspace switcher in the header."
          : " Create a new organization to get started."}
      </p>
      <div className="flex justify-center gap-3">
        {hasOrganization ? (
          <Button variant="outline" asChild>
            <Link href="/dashboard">Go to Dashboard</Link>
          </Button>
        ) : (
          <Button onClick={onCreateOrg}>
            <Building2 className="mr-2 h-4 w-4" />
            Create Organization
          </Button>
        )}
      </div>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        <Skeleton className="h-10 w-24" />
        <Skeleton className="h-10 w-24" />
        <Skeleton className="h-10 w-24" />
      </div>
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// Wizard Return Banner
// ============================================================================

function WizardReturnBanner({
  orgId,
  onDismiss
}: {
  orgId: string;
  onDismiss: () => void;
}) {
  const router = useRouter();
  const { data: invitationsData } = useOrganizationInvitations(orgId);
  const pendingInvitations = invitationsData?.invitations?.filter(
    (inv: { status: string }) => inv.status === "pending"
  ) || [];
  const hasInvitations = pendingInvitations.length > 0;

  const handleContinueWizard = () => {
    // Go to the next step (profile) since they're on team step
    router.push(`/settings/organization/setup?step=profile`);
  };

  const handleBackToWizard = () => {
    router.push(`/settings/organization/setup?step=team`);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-6"
    >
      <Alert className="border-primary/50 bg-primary/5">
        <CheckCircle2 className="h-4 w-4 text-primary" />
        <AlertTitle className="text-primary">Setup Wizard in Progress</AlertTitle>
        <AlertDescription className="mt-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-sm">
              {hasInvitations ? (
                <>
                  Great! You&apos;ve sent {pendingInvitations.length} {pendingInvitations.length === 1 ? "invitation" : "invitations"}.
                  Ready to continue with the setup?
                </>
              ) : (
                <>
                  You&apos;re setting up your organization. Invite team members or continue to the next step.
                </>
              )}
            </div>
            <div className="flex gap-2 flex-shrink-0">
              <Button variant="ghost" size="sm" onClick={onDismiss}>
                Stay Here
              </Button>
              {hasInvitations ? (
                <Button size="sm" onClick={handleContinueWizard}>
                  Continue Setup
                  <ArrowRight className="ml-1 h-3 w-3" />
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={handleBackToWizard}>
                  <ArrowLeft className="mr-1 h-3 w-3" />
                  Back to Wizard
                </Button>
              )}
            </div>
          </div>
        </AlertDescription>
      </Alert>
    </motion.div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

const TEAM_TABS = ["members", "invitations", "settings"] as const;

const TAB_HINTS: Record<(typeof TEAM_TABS)[number], string> = {
  members: "View roles, search and filter members, and manage branch assignments.",
  invitations: "Invite new people by email or share your organization switch link.",
  settings: "Update organization details, sharing links, and danger-zone actions.",
};

export default function TeamManagement() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [showCreateOrgDialog, setShowCreateOrgDialog] = useState(false);
  const { data, isLoading } = useWorkspaces();

  const tabParam = searchParams.get("tab");
  const activeTab =
    tabParam && TEAM_TABS.includes(tabParam as (typeof TEAM_TABS)[number])
      ? tabParam
      : "members";

  const initialBranchFilter = useMemo(() => {
    const branchId = searchParams.get("branchId");
    const branchName = searchParams.get("branchName");
    if (branchId && branchName) {
      return { branchId, branchName };
    }
    return null;
  }, [searchParams]);

  const showWizardBanner = searchParams.get("from") === "wizard";

  const dismissWizardBanner = useCallback(() => {
    const p = new URLSearchParams(searchParams.toString());
    p.delete("from");
    const qs = p.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  const setActiveTab = useCallback(
    (tab: string) => {
      const p = new URLSearchParams(searchParams.toString());
      p.set("tab", tab);
      const qs = p.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  // Find workspaces
  const workspaces = data?.workspaces || [];
  const activeWorkspace = workspaces.find((w) => w.id === data?.activeWorkspaceId);
  const isOrgWorkspace = activeWorkspace?.type === "organization";
  const orgId = activeWorkspace?.orgId;
  const hasOrganization = workspaces.some((w) => w.type === "organization");

  const handleCreateOrg = () => {
    setShowCreateOrgDialog(true);
  };

  const { data: membersData } = useOrganizationMembers(orgId);
  const { data: invitationsData } = useOrganizationInvitations(orgId);
  const memberCount = membersData?.members?.length ?? 0;
  const pendingInviteCount =
    invitationsData?.invitations?.filter((inv: { status: string }) => inv.status === "pending").length ?? 0;

  if (isLoading) {
    return <LoadingSkeleton />;
  }

  if (!activeWorkspace) {
    return (
      <>
        <NoOrganization onCreateOrg={handleCreateOrg} />
        <CreateOrganizationDialog
          open={showCreateOrgDialog}
          onOpenChange={setShowCreateOrgDialog}
        />
      </>
    );
  }

  if (!isOrgWorkspace || !orgId) {
    return (
      <>
        <PersonalWorkspaceMessage
          onCreateOrg={handleCreateOrg}
          hasOrganization={hasOrganization}
        />
        <CreateOrganizationDialog
          open={showCreateOrgDialog}
          onOpenChange={setShowCreateOrgDialog}
        />
      </>
    );
  }

  return (
    <motion.div
      variants={pageTransition}
      initial="hidden"
      animate="visible"
      className="space-y-6"
    >
      {/* Show wizard return banner if coming from setup wizard */}
      {showWizardBanner && (
        <WizardReturnBanner
          orgId={orgId}
          onDismiss={dismissWizardBanner}
        />
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <div className="border-b border-border/80 overflow-x-auto">
          <TabsList className="h-auto w-max justify-start rounded-none bg-transparent p-0">
            <TabsTrigger
              value="members"
              className={cn(
                "gap-2 rounded-none border-b-2 border-transparent px-4 pb-3 pt-1",
                "data-[state=active]:border-primary data-[state=active]:bg-transparent",
                "data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:font-semibold"
              )}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              Members
              {memberCount > 0 ? (
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs font-normal tabular-nums">
                  {memberCount}
                </span>
              ) : null}
            </TabsTrigger>
            <TabsTrigger
              value="invitations"
              className={cn(
                "gap-2 rounded-none border-b-2 border-transparent px-4 pb-3 pt-1",
                "data-[state=active]:border-primary data-[state=active]:bg-transparent",
                "data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:font-semibold"
              )}
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              Invitations
              {pendingInviteCount > 0 ? (
                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-normal text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 tabular-nums">
                  {pendingInviteCount}
                </span>
              ) : null}
            </TabsTrigger>
            <TabsTrigger
              value="settings"
              className={cn(
                "gap-2 rounded-none border-b-2 border-transparent px-4 pb-3 pt-1",
                "data-[state=active]:border-primary data-[state=active]:bg-transparent",
                "data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:font-semibold"
              )}
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              Settings
            </TabsTrigger>
          </TabsList>
        </div>

        <p className="text-sm text-muted-foreground">
          {TAB_HINTS[activeTab as (typeof TEAM_TABS)[number]]}
        </p>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            variants={fadeInUp}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="mt-4"
          >
            <TabsContent value="members" className="mt-0">
              <MembersTab orgId={orgId} initialBranchFilter={initialBranchFilter} />
            </TabsContent>
            <TabsContent value="invitations" className="mt-0">
              <InvitationsTab orgId={orgId} />
            </TabsContent>
            <TabsContent value="settings" className="mt-0">
              <OrgSettingsTab orgId={orgId} />
            </TabsContent>
          </motion.div>
        </AnimatePresence>
      </Tabs>
    </motion.div>
  );
}

