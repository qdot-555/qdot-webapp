"use client";

import { useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Users, Mail, Settings, CheckCircle2, ArrowRight, ArrowLeft, ShieldCheck } from "lucide-react";
import { useOrganizationMembers } from "@/lib/hooks/useWorkspaces";
import { useOrganizationSettingsScope } from "@/components/settings/OrganizationSettingsScope";
import { useOrganizationInvitations } from "@/lib/hooks/useInvitations";
import { cn } from "@/lib/utils";
import { fadeInUp, pageTransition } from "@/lib/animations";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import MembersTab from "./MembersTab";
import InvitationsTab from "./InvitationsTab";
import OrgSettingsTab from "./OrgSettingsTab";
import CollaboratorsTab from "./CollaboratorsTab";

function WizardReturnBanner({
  orgId,
  onDismiss,
}: {
  orgId: string;
  onDismiss: () => void;
}) {
  const router = useRouter();
  const { data: invitationsData } = useOrganizationInvitations(orgId);
  const pendingInvitations =
    invitationsData?.invitations?.filter(
      (inv: { status: string }) => inv.status === "pending"
    ) || [];
  const hasInvitations = pendingInvitations.length > 0;

  const handleContinueWizard = () => {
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
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm">
              {hasInvitations ? (
                <>
                  Great! You&apos;ve sent {pendingInvitations.length}{" "}
                  {pendingInvitations.length === 1 ? "invitation" : "invitations"}. Ready
                  to continue with the setup?
                </>
              ) : (
                <>
                  You&apos;re setting up your organization. Invite team members or continue
                  to the next step.
                </>
              )}
            </div>
            <div className="flex flex-shrink-0 gap-2">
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

const TEAM_TABS = ["members", "invitations", "collaborators", "settings"] as const;

const TAB_HINTS: Record<(typeof TEAM_TABS)[number], string> = {
  members: "View roles, search and filter members, and manage branch assignments.",
  invitations: "Invite new people by email or share your organization switch link.",
  collaborators: "View and remove collaborators who have been assigned to tasks.",
  settings: "Update organization details, sharing links, and danger-zone actions.",
};

export default function TeamManagement() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { orgId } = useOrganizationSettingsScope();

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

  const { data: membersData } = useOrganizationMembers(orgId);
  const { data: invitationsData } = useOrganizationInvitations(orgId);
  const { data: collaboratorsData } = useQuery({
    queryKey: ["collaborators", orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const res = await fetch(`/api/organizations/${orgId}/collaborators`);
      const data = await res.json();
      return data.collaborators ?? [];
    },
    enabled: Boolean(orgId),
  });

  const allMembers: Array<{ role: string; userId: string }> = membersData?.members ?? [];
  const memberCount = allMembers.filter((m) => m.role !== "collaborator").length;
  const collaboratorCount = collaboratorsData
    ? collaboratorsData.length
    : allMembers.filter((m) => m.role === "collaborator").length;
  // We rely on the MembersTab to know current user role; pass null and let CollaboratorsTab default to canEdit=true for owners/admins
  const currentUserOrgRole: string | null = null;
  const pendingInviteCount =
    invitationsData?.invitations?.filter(
      (inv: { status: string }) => inv.status === "pending"
    ).length ?? 0;

  return (
    <motion.div
      variants={pageTransition}
      initial="hidden"
      animate="visible"
      className="space-y-6"
    >
      {showWizardBanner && (
        <WizardReturnBanner orgId={orgId} onDismiss={dismissWizardBanner} />
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <div className="overflow-x-auto border-b border-border/80">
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
                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-normal text-amber-800 tabular-nums dark:bg-amber-900/40 dark:text-amber-200">
                  {pendingInviteCount}
                </span>
              ) : null}
            </TabsTrigger>
            <TabsTrigger
              value="collaborators"
              className={cn(
                "gap-2 rounded-none border-b-2 border-transparent px-4 pb-3 pt-1",
                "data-[state=active]:border-primary data-[state=active]:bg-transparent",
                "data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:font-semibold"
              )}
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Collaborators
              {collaboratorCount > 0 ? (
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs font-normal tabular-nums">
                  {collaboratorCount}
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
            <TabsContent value="collaborators" className="mt-0">
              <CollaboratorsTab orgId={orgId} currentUserRole={currentUserOrgRole} />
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
