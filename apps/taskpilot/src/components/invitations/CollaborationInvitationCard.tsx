"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Handshake, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  InvitationApiError,
  useAcceptInvitation,
  useDeclineInvitation,
  type CollaborationOrgOption,
  type Invitation,
} from "@/lib/hooks/useInvitations";
import { needsOrgChoice } from "@/lib/invitations/org-choice";
import { OrgChoiceList, orgChoiceConfirmLabel } from "./OrgChoiceList";

/**
 * A collaboration invitation sent to the user's email, answered right on the dashboard (same look
 * as the task "Collaboration invitation" card). Accept: with a choice to make, the user's
 * organizations open inside the card and one more click accepts; otherwise it accepts at once.
 */
export function CollaborationInvitationCard({ invitation }: { invitation: Invitation }) {
  const router = useRouter();
  const acceptInvitation = useAcceptInvitation();
  const declineInvitation = useDeclineInvitation();
  const [options, setOptions] = useState<CollaborationOrgOption[]>(invitation.collaborationOrgs ?? []);
  const [choosing, setChoosing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [acting, setActing] = useState<"accept" | "decline" | null>(null);

  const inviterName = invitation.organization?.name || "An organization";
  const token = invitation.token;
  if (!token) return null;

  const openChoice = (list: CollaborationOrgOption[]) => {
    setOptions(list);
    setSelected((cur) => (cur && list.some((o) => o.orgId === cur) ? cur : list[0]?.orgId ?? null));
    setChoosing(true);
  };

  const accept = async (recipientOrgId?: string) => {
    if (!recipientOrgId && needsOrgChoice(options)) {
      openChoice(options);
      return;
    }
    setActing("accept");
    try {
      const result = await acceptInvitation.mutateAsync({ token, recipientOrgId });
      const recipient = result.recipientOrganization?.name as string | undefined;
      if (result.requestSent) {
        toast.success(`Sent to ${recipient ?? "your organization"}. Its owners or admins will decide.`);
      } else if (result.awaitingOrganization) {
        toast.success(`Accepted. Create your organization to finish connecting with ${inviterName}.`);
      } else {
        toast.success(`${recipient ?? "Your organization"} and ${inviterName} are now collaborators.`);
      }
      setChoosing(false);
      router.refresh();
    } catch (err) {
      const apiErr = err instanceof InvitationApiError ? err : null;
      if (apiErr?.code === "org_selection_required" || apiErr?.code === "invalid_recipient_org") {
        // Their organizations changed since the list loaded: choose again from the current one.
        const fresh = (apiErr.data as { collaborationOrgs?: CollaborationOrgOption[] }).collaborationOrgs ?? [];
        if (fresh.length > 0) {
          openChoice(fresh);
          return;
        }
      }
      toast.error(apiErr?.message || (err instanceof Error ? err.message : "Failed to accept invitation"));
    } finally {
      setActing(null);
    }
  };

  const decline = async () => {
    setActing("decline");
    try {
      await declineInvitation.mutateAsync(token);
      toast.success(`Declined ${inviterName}'s invitation`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to decline invitation");
    } finally {
      setActing(null);
    }
  };

  const busy = acting !== null;
  return (
    <div
      role="status"
      className="rounded-xl border border-amber-500/30 bg-amber-500/[0.07] p-4 shadow-sm transition-all"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/25">
            <Handshake className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Collaboration invitation
              </span>
              <Badge
                variant="outline"
                className="text-[10px] font-normal border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
              >
                Pending
              </Badge>
            </div>
            <p className="text-sm font-semibold text-foreground mt-0.5">
              {inviterName} wants to collaborate with your organization
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {invitation.invitedBy?.displayName ? (
                <>
                  Invited by <strong className="text-foreground">{invitation.invitedBy.displayName}</strong> ·{" "}
                </>
              ) : null}
              sent to {invitation.email}
            </p>
          </div>
        </div>

        {!choosing ? (
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center pt-1 sm:pt-0">
            <Button
              size="sm"
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
              disabled={busy}
              onClick={() => accept()}
            >
              {acting === "accept" ? <LoadingSpinner size="sm" className="mr-1.5" /> : <Check className="h-3.5 w-3.5 mr-1.5" />}
              Accept
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs text-destructive hover:bg-destructive/10"
              disabled={busy}
              onClick={decline}
            >
              {acting === "decline" ? <LoadingSpinner size="sm" className="mr-1.5" /> : <X className="h-3.5 w-3.5 mr-1.5" />}
              Decline
            </Button>
          </div>
        ) : null}
      </div>

      {choosing ? (
        <div className="mt-4 border-t border-amber-500/20 pt-4 sm:pl-12">
          <p className="mb-2 text-sm font-medium">Which of your organizations should collaborate with {inviterName}?</p>
          <OrgChoiceList
            options={options}
            value={selected}
            onChange={setSelected}
            idPrefix={`inv-${invitation.id}`}
            disabled={busy}
          />
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy} onClick={() => setChoosing(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
              disabled={!selected || busy}
              onClick={() => selected && accept(selected)}
            >
              {acting === "accept" ? <LoadingSpinner size="sm" className="mr-1.5" /> : <Check className="h-3.5 w-3.5 mr-1.5" />}
              {orgChoiceConfirmLabel(options, selected)}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default CollaborationInvitationCard;
