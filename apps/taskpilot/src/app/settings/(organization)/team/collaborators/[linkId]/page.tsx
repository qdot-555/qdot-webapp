import { SettingsPageLayout } from "@/components/settings";
import { Building2 } from "lucide-react";
import CollaboratorDetailsView from "./CollaboratorDetailsView";

/** Organization settings → Team → Collaborators → one collaborator organization. */
export default async function CollaboratorDetailsPage({
  params,
}: {
  params: Promise<{ linkId: string }>;
}) {
  const { linkId } = await params;
  return (
    <SettingsPageLayout
      icon={Building2}
      title="Collaborator"
      description="Contacts, company details and every task shared between your organizations"
      maxWidth="xl"
      variant="plain"
    >
      <CollaboratorDetailsView linkId={linkId} />
    </SettingsPageLayout>
  );
}
