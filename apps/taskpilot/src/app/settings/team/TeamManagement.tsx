"use client";

import { useState, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users, Mail, Settings, Building2, AlertCircle, CheckCircle2, ArrowRight, ArrowLeft } from "lucide-react";
import { useWorkspaces } from "@/lib/hooks/useWorkspaces";
import { useOrganizationInvitations } from "@/lib/hooks/useInvitations";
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
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="visible"
      className="flex flex-col items-center justify-center py-16 px-4 text-center"
    >
      <div className="rounded-full bg-muted p-4 mb-4">
        <Building2 className="h-8 w-8 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold mb-2">No Organization Found</h3>
      <p className="text-muted-foreground mb-6 max-w-sm">
        You need to be part of an organization to manage team members.
        Create an organization or join one through an invitation.
      </p>
      <Button onClick={onCreateOrg}>
        <Building2 className="mr-2 h-4 w-4" />
        Create Organization
      </Button>
    </motion.div>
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
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="visible"
      className="flex flex-col items-center justify-center py-16 px-4 text-center"
    >
      <div className="rounded-full bg-amber-100 dark:bg-amber-900/30 p-4 mb-4">
        <AlertCircle className="h-8 w-8 text-amber-600 dark:text-amber-400" />
      </div>
      <h3 className="text-lg font-semibold mb-2">Personal Workspace Selected</h3>
      <p className="text-muted-foreground mb-6 max-w-sm">
        Team management is available for organization workspaces.
        {hasOrganization
          ? "Switch to your organization workspace using the workspace switcher in the header."
          : "Create a new organization to get started."}
      </p>
      <div className="flex gap-3">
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
    </motion.div>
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
        <TabsList className="grid w-full max-w-lg grid-cols-3">
          <TabsTrigger value="members" className="gap-2">
            <Users className="h-4 w-4" />
            <span className="hidden sm:inline">Members</span>
          </TabsTrigger>
          <TabsTrigger value="invitations" className="gap-2">
            <Mail className="h-4 w-4" />
            <span className="hidden sm:inline">Invitations</span>
          </TabsTrigger>
          <TabsTrigger value="settings" className="gap-2">
            <Settings className="h-4 w-4" />
            <span className="hidden sm:inline">Settings</span>
          </TabsTrigger>
        </TabsList>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            variants={fadeInUp}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="mt-6"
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

