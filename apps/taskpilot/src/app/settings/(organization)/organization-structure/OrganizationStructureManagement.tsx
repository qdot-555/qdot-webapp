"use client";

import { motion } from "framer-motion";
import { Building2, AlertCircle, ArrowLeft, CheckCircle2, ArrowRight } from "lucide-react";
import { useOrganizationSettingsScope } from "@/components/settings/OrganizationSettingsScope";
import { useBranches } from "@/lib/hooks/useBranches";
import { fadeInUp } from "@/lib/animations";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import Link from "next/link";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import BranchesTab from "./BranchesTab";
import CreateOrganizationDialog from "@/components/workspace/CreateOrganizationDialog";
import { StructureEmptyState } from "./structure-ui";
import { useState, useMemo, useCallback } from "react";

// ============================================================================
// Empty/Error States
// ============================================================================

function NoOrganization({ onCreateOrg }: { onCreateOrg: () => void }) {
  return (
    <StructureEmptyState
      icon={Building2}
      title="No organization yet"
      description="Create an organization to define departments, offices, and teams."
      action={
        <Button onClick={onCreateOrg}>
          <Building2 className="mr-2 h-4 w-4" />
          Create organization
        </Button>
      }
    />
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
    <StructureEmptyState
      icon={AlertCircle}
      title="Switch to your organization"
      description={
        hasOrganization
          ? "Organization structure is managed in your org workspace. Use the workspace switcher in the header."
          : "Create an organization workspace to set up branches and hierarchy."
      }
      action={
        hasOrganization ? (
          <Button variant="outline" asChild>
            <Link href="/dashboard">Go to dashboard</Link>
          </Button>
        ) : (
          <Button onClick={onCreateOrg}>
            <Building2 className="mr-2 h-4 w-4" />
            Create organization
          </Button>
        )
      }
    />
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
  const { orgId } = useOrganizationSettingsScope();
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

