"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { KeyRound } from "lucide-react";
import { SettingsPageLayout } from "@/components/settings";
import { CredentialDataGrid } from "@/components/credentials";
import { useOrganizationSettingsScope } from "@/components/settings/OrganizationSettingsScope";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { canManageCredentials } from "@/lib/auth/roles";

function CredentialsGridWithParams({ orgId }: { orgId: string }) {
  const searchParams = useSearchParams();
  const initialCustomerId = searchParams.get("customerId");
  return <CredentialDataGrid orgId={orgId} initialCustomerId={initialCustomerId} />;
}

export default function CredentialsPage() {
  const { orgId, role } = useOrganizationSettingsScope();
  const canAccessCredentials = canManageCredentials(role);

  if (!canAccessCredentials) {
    return (
      <SettingsPageLayout
        icon={KeyRound}
        title="Credential Manager"
        description="Securely store and manage customer portal credentials"
        maxWidth="full"
        variant="plain"
      >
        <Alert>
          <AlertTitle>Admin access required</AlertTitle>
          <AlertDescription>
            Only organization owners and admins can manage shared credentials. Team members can view
            and copy customer credentials directly from the task board.
          </AlertDescription>
        </Alert>
      </SettingsPageLayout>
    );
  }

  return (
    <SettingsPageLayout
      icon={KeyRound}
      title="Credential Manager"
      description="Securely store and manage customer portal credentials"
      maxWidth="full"
      variant="plain"
    >
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <CredentialsGridWithParams orgId={orgId} />
      </Suspense>
    </SettingsPageLayout>
  );
}
