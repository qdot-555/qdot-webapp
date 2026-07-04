"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { format, formatDistanceToNow } from "date-fns";
import {
  Mail,
  Clock,
  X,
  Plus,
  Copy,
  MoreHorizontal,
  RefreshCw,
  Link2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { staggerContainer, staggerItem } from "@/lib/animations";
import {
  useOrganizationInvitations,
  useCancelInvitation,
  type Invitation,
} from "@/lib/hooks/useInvitations";
import { useOrganization } from "@/lib/hooks/useWorkspaces";
import InviteMemberDialog from "./InviteMemberDialog";
import { toast } from "sonner";
import {
  TeamDialogFooter,
  TeamDialogHeader,
  TeamEmptyState,
  TeamListRow,
  TeamOrgLinkCard,
  TeamToolbar,
  teamDialogContentClass,
} from "./team-ui";

const statusConfig: Record<string, { label: string; className: string }> = {
  pending: {
    label: "Pending",
    className: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300",
  },
  accepted: {
    label: "Accepted",
    className: "border-green-200 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950/30 dark:text-green-300",
  },
  declined: {
    label: "Declined",
    className: "border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/30 dark:text-red-300",
  },
  expired: { label: "Expired", className: "bg-muted text-muted-foreground" },
  revoked: { label: "Revoked", className: "bg-muted text-muted-foreground" },
};

function InvitationRow({ invitation, onCancel, onCopyLink }: {
  invitation: Invitation;
  onCancel: (inv: Invitation) => void;
  onCopyLink: (inv: Invitation) => void;
}) {
  const status = statusConfig[invitation.status] || statusConfig.pending;
  const isPending = invitation.status === "pending";
  const expiresAt = new Date(invitation.expiresAt);
  const isExpired = expiresAt < new Date();

  return (
    <motion.div variants={staggerItem}>
      <TeamListRow>
        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate font-medium">{invitation.email}</span>
                <Badge variant="outline" className={cn("shrink-0", status.className)}>
                  {isExpired && isPending ? "Expired" : status.label}
                </Badge>
                <Badge variant="secondary" className="shrink-0 capitalize">
                  {invitation.role}
                </Badge>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                <Clock className="h-3 w-3" aria-hidden="true" />
                <span>
                  {isPending && !isExpired
                    ? `Expires ${formatDistanceToNow(expiresAt, { addSuffix: true })}`
                    : `Sent ${format(new Date(invitation.createdAt), "MMM d, yyyy")}`}
                </span>
              </div>
            </div>
          </div>

          {isPending && !isExpired && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  aria-label={`Invitation actions for ${invitation.email}`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => onCopyLink(invitation)}>
                  <Copy className="mr-2 h-4 w-4" />
                  Copy invite link
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onCancel(invitation)}
                  className="text-destructive focus:text-destructive"
                >
                  <X className="mr-2 h-4 w-4" />
                  Revoke invitation
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </TeamListRow>
    </motion.div>
  );
}

function InvitationsSkeleton() {
  return (
    <div className="space-y-3">
      {[1, 2].map((i) => (
        <div key={i} className="flex items-center justify-between gap-4 rounded-xl border p-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-32" />
            </div>
          </div>
          <Skeleton className="h-8 w-8 rounded" />
        </div>
      ))}
    </div>
  );
}

interface InvitationsTabProps {
  orgId: string;
}

export default function InvitationsTab({ orgId }: InvitationsTabProps) {
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [invitationToCancel, setInvitationToCancel] = useState<Invitation | null>(null);
  const [copiedOrgLink, setCopiedOrgLink] = useState(false);

  const { data, isLoading, refetch } = useOrganizationInvitations(orgId);
  const { data: orgData } = useOrganization(orgId);
  const cancelInvitation = useCancelInvitation(orgId);

  const invitations: Invitation[] = data?.invitations || [];
  const pendingInvitations = invitations.filter((i) => i.status === "pending");
  const deepLink = orgData?.organization?.deepLink;
  const deepLinkUrl =
    typeof window !== "undefined" && deepLink
      ? `${window.location.origin}${deepLink}`
      : null;

  const handleCopyLink = async (invitation: Invitation) => {
    const url = invitation.token
      ? `${window.location.origin}/invite/${invitation.token}`
      : invitation.invitationUrl;
    if (!url) {
      toast.error("Invite link is unavailable for this invitation");
      return;
    }
    await navigator.clipboard.writeText(url);
    toast.success("Invite link copied!");
  };

  const handleCopyOrgLink = async () => {
    if (!deepLinkUrl) return;
    await navigator.clipboard.writeText(deepLinkUrl);
    setCopiedOrgLink(true);
    toast.success("Organization link copied!");
    setTimeout(() => setCopiedOrgLink(false), 2000);
  };

  const handleCancel = async () => {
    if (!invitationToCancel) return;
    await cancelInvitation.mutateAsync(invitationToCancel.id);
    setInvitationToCancel(null);
  };

  if (isLoading) {
    return <InvitationsSkeleton />;
  }

  return (
    <div className="space-y-4">
      <TeamToolbar
        meta={
          invitations.length === 0
            ? "Send email invites or share your organization link with existing users."
            : `${pendingInvitations.length} pending · ${invitations.length} total invitation${invitations.length !== 1 ? "s" : ""}`
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => refetch()} aria-label="Refresh invitations">
              <RefreshCw className="mr-2 h-4 w-4" />
              Refresh
            </Button>
            <Button size="sm" onClick={() => setShowInviteDialog(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Invite member
            </Button>
          </>
        }
      >
        {deepLinkUrl ? (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Organization switch link available below for existing members.
          </p>
        ) : null}
      </TeamToolbar>

      {deepLinkUrl ? (
        <TeamOrgLinkCard
          value={deepLinkUrl}
          onCopy={handleCopyOrgLink}
          copied={copiedOrgLink}
        />
      ) : null}

      {invitations.length === 0 ? (
        <TeamEmptyState
          icon={Mail}
          title="No invitations yet"
          description="Invite team members by email. They'll receive a link to join and can be assigned to branches before they accept."
          action={
            <Button onClick={() => setShowInviteDialog(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Invite member
            </Button>
          }
        />
      ) : (
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="space-y-3"
        >
          {invitations.map((invitation) => (
            <InvitationRow
              key={invitation.id}
              invitation={invitation}
              onCancel={setInvitationToCancel}
              onCopyLink={handleCopyLink}
            />
          ))}
        </motion.div>
      )}

      <InviteMemberDialog
        orgId={orgId}
        open={showInviteDialog}
        onOpenChange={setShowInviteDialog}
      />

      <Dialog open={!!invitationToCancel} onOpenChange={() => setInvitationToCancel(null)}>
        <DialogContent className={teamDialogContentClass}>
          <TeamDialogHeader
            icon={X}
            title="Revoke invitation?"
            description={
              <>
                Revoke the invitation for{" "}
                <span className="font-medium text-foreground">
                  {invitationToCancel?.email}
                </span>
                ? They won&apos;t be able to join using this invite link.
              </>
            }
          />
          <TeamDialogFooter>
            <Button variant="outline" onClick={() => setInvitationToCancel(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleCancel}
              loading={cancelInvitation.isPending}
              loadingText="Revoking..."
            >
              Revoke invitation
            </Button>
          </TeamDialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
