"use client";

import { KeyRound, AlertCircle, Building2 } from "lucide-react";
import { SettingsPageLayout } from "@/components/settings";
import { CredentialDataGrid } from "@/components/credentials";
import { useWorkspaces } from "@/lib/hooks/useWorkspaces";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function CredentialsPage() {
  const { data: workspaceData, isLoading } = useWorkspaces();
  const workspaces = workspaceData?.workspaces || [];
  const activeWorkspace = workspaces.find((w) => w.id === workspaceData?.activeWorkspaceId);
  const orgId = activeWorkspace?.orgId;
  const isOrganization = activeWorkspace?.type === "organization";
  const userRole = activeWorkspace?.role;
  const canAccessCredentials = userRole === "owner" || userRole === "admin";

  if (isLoading) {
    return (
      <SettingsPageLayout
        icon={KeyRound}
        title="Credential Manager"
        description="Securely store and manage external application credentials"
        maxWidth="full"
        variant="plain"
      >
        <div className="space-y-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </SettingsPageLayout>
    );
  }

  // Personal workspace - no credentials
  if (!isOrganization) {
    return (
      <SettingsPageLayout
        icon={KeyRound}
        title="Credential Manager"
        description="Securely store and manage external application credentials"
        maxWidth="lg"
        variant="plain"
      >
        <Alert>
          <Building2 className="h-4 w-4" />
          <AlertTitle>Organization Feature</AlertTitle>
          <AlertDescription>
            Credential management is only available for organization workspaces.
            Switch to an organization workspace or create one to use this feature.
          </AlertDescription>
        </Alert>
      </SettingsPageLayout>
    );
  }

  // Not admin/owner
  if (!canAccessCredentials) {
    return (
      <SettingsPageLayout
        icon={KeyRound}
        title="Credential Manager"
        description="Securely store and manage external application credentials"
        maxWidth="lg"
        variant="plain"
      >
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Access Restricted</AlertTitle>
          <AlertDescription>
            Only organization owners and admins can access credential management.
            Contact your organization administrator if you need access.
          </AlertDescription>
        </Alert>
      </SettingsPageLayout>
    );
  }

  return (
    <SettingsPageLayout
      icon={KeyRound}
      title="Credential Manager"
      description="Securely store and manage external application credentials for your organization"
      maxWidth="full"
      variant="plain"
    >
      <CredentialDataGrid orgId={orgId!} />
    </SettingsPageLayout>
  );
}
