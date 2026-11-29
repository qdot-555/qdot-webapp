"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail, ArrowRight, Handshake, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import CreateOrganizationDialog from "@/components/workspace/CreateOrganizationDialog";
import { usePendingInvitations, type Invitation } from "@/lib/hooks/useInvitations";
import { CollaborationInvitationCard } from "./CollaborationInvitationCard";

/** "join X" for a membership; collaborators are asked to work together, not to join. */
function invitationHeadline(inv: Invitation): string {
  const orgName = inv.organization?.name || "an organization";
  return inv.role === "collaborator"
    ? `${orgName} wants to collaborate with you`
    : `You've been invited to join ${orgName}`;
}

/**
 * Dashboard banner listing pending organization invitations for the signed-in user, and
 * collaborator invitations they accepted that wait for them to create an organization.
 */
export default function PendingInvitationsBanner() {
  const { data, isLoading } = usePendingInvitations();
  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const all = data?.invitations ?? [];
  // Collaboration invitations are answered right here (their own card); team invitations link to
  // the invitation page.
  const collaborations = all.filter((inv) => inv.role === "collaborator" && inv.token);
  const invitations = all.filter((inv) => !collaborations.includes(inv));
  const awaiting = data?.awaitingOrganization ?? [];

  if (isLoading || (all.length === 0 && awaiting.length === 0)) {
    return null;
  }

  return (
    <div className="mb-8 space-y-3">
      {awaiting.length > 0 ? (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex gap-3 min-w-0">
            <Handshake className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
            <div className="min-w-0">
              <p className="text-sm font-medium">
                Create your organization to finish connecting with{" "}
                {awaiting.map((a) => a.organizationName).join(", ")}
              </p>
              <p className="text-sm text-muted-foreground">
                You accepted the collaboration invitation. Collaboration happens between organizations, so it
                connects as soon as yours exists.
              </p>
            </div>
          </div>
          <Button size="sm" className="shrink-0 gap-1.5" onClick={() => setCreateOrgOpen(true)}>
            <Building2 className="h-3.5 w-3.5" />
            Create organization
          </Button>
          <CreateOrganizationDialog open={createOrgOpen} onOpenChange={setCreateOrgOpen} />
        </div>
      ) : null}

      {collaborations.map((inv) => (
        <CollaborationInvitationCard key={inv.id} invitation={inv} />
      ))}

      {invitations.length > 0 ? <PendingList invitations={invitations} /> : null}
    </div>
  );
}

function PendingList({ invitations }: { invitations: Invitation[] }) {
  const primary = invitations[0];
  const invitePath = primary.token
    ? `/invite/${primary.token}`
    : primary.invitationUrl || "/dashboard";
  const extraCount = invitations.length - 1;

  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex gap-3 min-w-0">
        <Mail
          className="mt-0.5 h-5 w-5 shrink-0 text-primary"
          aria-hidden
        />
        <div className="min-w-0">
          <p className="text-sm font-medium">{invitationHeadline(primary)}</p>
          <p className="text-sm text-muted-foreground">
            {primary.invitedBy?.displayName
              ? `${primary.invitedBy.displayName} invited you`
              : "Review the invitation to accept or decline"}
            {extraCount > 0
              ? ` · +${extraCount} more invitation${extraCount === 1 ? "" : "s"}`
              : null}
          </p>
          {extraCount > 0 ? (
            <ul className="mt-2 space-y-1">
              {invitations.slice(1).map((inv) => (
                <li key={inv.id}>
                  <Link
                    href={inv.token ? `/invite/${inv.token}` : "/dashboard"}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    {inv.organization?.name || "Organization"}
                    {inv.role === "collaborator" ? " · collaboration" : null}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <Button size="sm" className="shrink-0" asChild>
        <Link href={invitePath}>
          Review invitation
          <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
        </Link>
      </Button>
    </div>
  );
}
