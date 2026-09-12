"use client";

import { KeyRound } from "lucide-react";
import { SettingsPageLayout } from "@/components/settings";
import { CredentialDataGrid } from "@/components/credentials";
import { useOrganizationSettingsScope } from "@/components/settings/OrganizationSettingsScope";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function CredentialsPage() {
  const { orgId, role } = useOrganizationSettingsScope();
  const canAccessCredentials = role === "owner" || role === "admin";

  if (!canAccessCredentials) {
    return (
      <SettingsPageLayout
        icon={KeyRound}
        title="Credential Manager"
        description="Securely store and manage external application credentials"
        maxWidth="full"
        variant="plain"
      >
        <Alert>
          <AlertTitle>Admin access required</AlertTitle>
          <AlertDescription>
            Only organization owners and admins can manage shared credentials.
          </AlertDescription>
        </Alert>
      </SettingsPageLayout>
    );
  }

  return (
    <SettingsPageLayout
      icon={KeyRound}
      title="Credential Manager"
      description="Securely store and manage external application credentials"
      maxWidth="full"
      variant="plain"
    >
      <CredentialDataGrid orgId={orgId} />
    </SettingsPageLayout>
  );
}
