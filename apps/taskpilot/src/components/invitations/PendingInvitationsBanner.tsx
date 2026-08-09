"use client";

import Link from "next/link";
import { Mail, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePendingInvitations } from "@/lib/hooks/useInvitations";

/**
 * Dashboard banner listing pending organization invitations for the signed-in user.
 */
export default function PendingInvitationsBanner() {
  const { data, isLoading } = usePendingInvitations();
  const invitations = data?.invitations ?? [];

  if (isLoading || invitations.length === 0) {
    return null;
  }

  const primary = invitations[0];
  const orgName = primary.organization?.name || "an organization";
  const invitePath = primary.token
    ? `/invite/${primary.token}`
    : primary.invitationUrl || "/dashboard";
  const extraCount = invitations.length - 1;

  return (
    <div
      role="status"
      className="mb-8 flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary/[0.06] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex gap-3 min-w-0">
        <Mail
          className="mt-0.5 h-5 w-5 shrink-0 text-primary"
          aria-hidden
        />
        <div className="min-w-0">
          <p className="text-sm font-medium">
            You&apos;ve been invited to join {orgName}
          </p>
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
