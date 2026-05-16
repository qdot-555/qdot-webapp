"use client";

import { motion } from "framer-motion";
import { Building2, AlertCircle, ArrowLeft, CheckCircle2, ArrowRight } from "lucide-react";
import { useWorkspaces } from "@/lib/hooks/useWorkspaces";
import { useBranches } from "@/lib/hooks/useBranches";
import { fadeInUp } from "@/lib/animations";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import Link from "next/link";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import BranchesTab from "./BranchesTab";
import CreateOrganizationDialog from "@/components/workspace/CreateOrganizationDialog";
import { useState, useMemo, useCallback } from "react";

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
        You need to be part of an organization to manage organizational structure.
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
        Organization structure management is available for organization workspaces.
        {hasOrganization
          ? " Switch to your organization workspace using the workspace switcher in the header."
          : " Create a new organization to get started."}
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
    <div className="space-y-4">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

// ============================================================================
// Wizard Return Banner
// ============================================================================

function WizardReturnBanner({
  orgId,
  returnStep,
  onDismiss
}: {
  orgId: string;
  returnStep: string;
  onDismiss: () => void;
}) {
  const router = useRouter();
  const { data: branchesData } = useBranches(orgId);
  const branches = branchesData?.branches || [];
  const hasBranches = branches.length > 0;

  const handleReturnToWizard = () => {
    // If they have branches, go to the next step (team), otherwise stay on structure
    const nextStep = hasBranches ? "team" : returnStep;
    router.push(`/settings/organization/setup?step=${nextStep}`);
  };

  const handleContinueToTeam = () => {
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
              {hasBranches ? (
                <>
                  Great! You&apos;ve created {branches.length} {branches.length === 1 ? "branch" : "branches"}.
                  Ready to continue with team invitations?
                </>
              ) : (
                <>
                  You&apos;re setting up your organization. Create at least one branch to continue with the setup wizard.
                </>
              )}
            </div>
            <div className="flex gap-2 flex-shrink-0">
              <Button variant="ghost" size="sm" onClick={onDismiss}>
                Stay Here
              </Button>
              {hasBranches ? (
                <Button size="sm" onClick={handleContinueToTeam}>
                  Continue to Team
                  <ArrowRight className="ml-1 h-3 w-3" />
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={handleReturnToWizard}>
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

export default function OrganizationStructureManagement() {
  const [showCreateOrgDialog, setShowCreateOrgDialog] = useState(false);
  const { data, isLoading, error } = useWorkspaces();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const { showWizardBanner, returnStep } = useMemo(() => {
    const fromWizard = searchParams.get("from") === "wizard";
    const step = searchParams.get("returnStep");
    if (fromWizard && step) {
      return { showWizardBanner: true as const, returnStep: step };
    }
    return { showWizardBanner: false as const, returnStep: null as string | null };
  }, [searchParams]);

  const dismissWizardBanner = useCallback(() => {
    const p = new URLSearchParams(searchParams.toString());
    p.delete("from");
    p.delete("returnStep");
    const qs = p.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  if (isLoading) {
    return <LoadingSkeleton />;
  }

  if (error) {
    return (
      <motion.div
        variants={fadeInUp}
        initial="hidden"
        animate="visible"
        className="flex flex-col items-center justify-center py-16 text-center"
      >
        <AlertCircle className="h-8 w-8 text-destructive mb-4" />
        <h3 className="text-lg font-semibold mb-2">Failed to load workspace</h3>
        <p className="text-muted-foreground">
          {error instanceof Error ? error.message : "An error occurred"}
        </p>
      </motion.div>
    );
  }

  // Find workspaces
  const workspaces = data?.workspaces || [];
  const activeWorkspace = workspaces.find((w) => w.id === data?.activeWorkspaceId);
  const hasOrganization = workspaces.some((w) => w.type === "organization");

  // No organization exists
  if (!hasOrganization) {
    return (
      <>
        <NoOrganization onCreateOrg={() => setShowCreateOrgDialog(true)} />
        <CreateOrganizationDialog
          open={showCreateOrgDialog}
          onOpenChange={setShowCreateOrgDialog}
        />
      </>
    );
  }

  // Personal workspace is active
  if (activeWorkspace?.type === "personal") {
    return (
      <>
        <PersonalWorkspaceMessage
          onCreateOrg={() => setShowCreateOrgDialog(true)}
          hasOrganization={hasOrganization}
        />
        <CreateOrganizationDialog
          open={showCreateOrgDialog}
          onOpenChange={setShowCreateOrgDialog}
        />
      </>
    );
  }

  // Organization workspace is active
  const orgId = activeWorkspace?.orgId;
  if (!orgId) {
    return <NoOrganization onCreateOrg={() => setShowCreateOrgDialog(true)} />;
  }

  return (
    <div>
      {showWizardBanner && returnStep && (
        <WizardReturnBanner
          orgId={orgId}
          returnStep={returnStep}
          onDismiss={dismissWizardBanner}
        />
      )}
      <BranchesTab orgId={orgId} />
    </div>
  );
}

