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
  CalendarClock,
  Archive,
  ArchiveRestore,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { staggerContainer, staggerItem } from "@/lib/animations";
import {
  useOrganizationInvitations,
  useCancelInvitation,
  useUpdateInvitation,
  type Invitation,
  type UpdateInvitationAction,
} from "@/lib/hooks/useInvitations";
import { useOrganization } from "@/lib/hooks/useWorkspaces";
import InviteMemberDialog from "./InviteMemberDialog";
import { toast } from "sonner";
import {
  TeamDialogBody,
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

function InvitationRow({
  invitation,
  isArchivedView,
  onCancel,
  onCopyLink,
  onExtend,
  onResend,
  onArchive,
  onUnarchive,
}: {
  invitation: Invitation;
  isArchivedView: boolean;
  onCancel: (inv: Invitation) => void;
  onCopyLink: (inv: Invitation) => void;
  onExtend: (inv: Invitation) => void;
  onResend: (inv: Invitation) => void;
  onArchive: (inv: Invitation) => void;
  onUnarchive: (inv: Invitation) => void;
}) {
  const status = statusConfig[invitation.status] || statusConfig.pending;
  const isPending = invitation.status === "pending";
  const expiresAt = new Date(invitation.expiresAt);
  const isExpired = expiresAt < new Date() || invitation.status === "expired";
  const canArchive = (isPending || invitation.status === "expired") && !invitation.archivedAt;
  const showActions = isPending || invitation.status === "expired" || isArchivedView;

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
                <Badge variant="outline" className={cn("shrink-0", isExpired && isPending ? statusConfig.expired.className : status.className)}>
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
                    : isExpired
                      ? `Expired ${format(expiresAt, "MMM d, yyyy")}`
                      : `Sent ${format(new Date(invitation.createdAt), "MMM d, yyyy")}`}
                </span>
              </div>
            </div>
          </div>

          {showActions && (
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
                {isArchivedView ? (
                  <DropdownMenuItem onClick={() => onUnarchive(invitation)}>
                    <ArchiveRestore className="mr-2 h-4 w-4" />
                    Restore invitation
                  </DropdownMenuItem>
                ) : (
                  <>
                    {isPending && !isExpired && (
                      <>
                        <DropdownMenuItem onClick={() => onCopyLink(invitation)}>
                          <Copy className="mr-2 h-4 w-4" />
                          Copy invite link
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onExtend(invitation)}>
                          <CalendarClock className="mr-2 h-4 w-4" />
                          Extend expiry
                        </DropdownMenuItem>
                      </>
                    )}
                    {isExpired && (
                      <DropdownMenuItem onClick={() => onResend(invitation)}>
                        <RefreshCw className="mr-2 h-4 w-4" />
                        Resend invitation
                      </DropdownMenuItem>
                    )}
                    {canArchive && (
                      <DropdownMenuItem onClick={() => onArchive(invitation)}>
                        <Archive className="mr-2 h-4 w-4" />
                        Archive invitation
                      </DropdownMenuItem>
                    )}
                    {isPending && (
                      <DropdownMenuItem
                        onClick={() => onCancel(invitation)}
                        className="text-destructive focus:text-destructive"
                      >
                        <X className="mr-2 h-4 w-4" />
                        Revoke invitation
                      </DropdownMenuItem>
                    )}
                  </>
                )}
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
  const [updateTarget, setUpdateTarget] = useState<{
    invitation: Invitation;
    action: UpdateInvitationAction;
  } | null>(null);
  const [expirationDays, setExpirationDays] = useState(7);
  const [copiedOrgLink, setCopiedOrgLink] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const { data, isLoading, refetch } = useOrganizationInvitations(orgId, showArchived);
  const { data: orgData } = useOrganization(orgId);
  const cancelInvitation = useCancelInvitation(orgId);
  const updateInvitation = useUpdateInvitation(orgId);

  const invitations: Invitation[] = data?.invitations || [];
  const pendingInvitations = invitations.filter((i) => i.status === "pending");
  const activeCount = data?.counts?.active ?? invitations.length;
  const archivedCount = data?.counts?.archived ?? 0;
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

  const openUpdateDialog = (invitation: Invitation, action: UpdateInvitationAction) => {
    setExpirationDays(7);
    setUpdateTarget({ invitation, action });
  };

  const handleUpdate = async () => {
    if (!updateTarget) return;
    const days = Math.min(30, Math.max(1, Math.round(Number(expirationDays)) || 7));
    await updateInvitation.mutateAsync({
      invitationId: updateTarget.invitation.id,
      action: updateTarget.action,
      expirationDays: days,
    });
    setUpdateTarget(null);
  };

  const handleArchiveToggle = async (invitation: Invitation, action: "archive" | "unarchive") => {
    await updateInvitation.mutateAsync({
      invitationId: invitation.id,
      action,
    });
  };

  if (isLoading) {
    return <InvitationsSkeleton />;
  }

  return (
    <div className="space-y-4">
      <TeamToolbar
        meta={
          activeCount + archivedCount === 0
            ? "Send email invites or share your organization link with existing users."
            : showArchived
              ? `${archivedCount} archived invitation${archivedCount !== 1 ? "s" : ""}`
              : `${pendingInvitations.length} pending · ${activeCount} active`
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
        <Tabs
          value={showArchived ? "archived" : "active"}
          onValueChange={(v) => setShowArchived(v === "archived")}
        >
          <TabsList>
            <TabsTrigger value="active">Active ({activeCount})</TabsTrigger>
            <TabsTrigger value="archived">Archived ({archivedCount})</TabsTrigger>
          </TabsList>
        </Tabs>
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
          icon={showArchived ? Archive : Mail}
          title={showArchived ? "No archived invitations" : "No invitations yet"}
          description={
            showArchived
              ? "Accepted invitations are archived automatically. You can also archive pending invites from the Active list."
              : "Invite team members by email. They'll receive a link to join and can be assigned to branches before they accept."
          }
          action={
            showArchived ? undefined : (
              <Button onClick={() => setShowInviteDialog(true)}>
                <Plus className="mr-2 h-4 w-4" />
                Invite member
              </Button>
            )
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
              isArchivedView={showArchived}
              onCancel={setInvitationToCancel}
              onCopyLink={handleCopyLink}
              onExtend={(inv) => openUpdateDialog(inv, "extend")}
              onResend={(inv) => openUpdateDialog(inv, "resend")}
              onArchive={(inv) => void handleArchiveToggle(inv, "archive")}
              onUnarchive={(inv) => void handleArchiveToggle(inv, "unarchive")}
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

      <Dialog open={!!updateTarget} onOpenChange={() => setUpdateTarget(null)}>
        <DialogContent className={teamDialogContentClass}>
          <TeamDialogHeader
            icon={updateTarget?.action === "resend" ? RefreshCw : CalendarClock}
            title={updateTarget?.action === "resend" ? "Resend invitation" : "Extend expiry"}
            description={
              updateTarget?.action === "resend" ? (
                <>
                  Send a new invite link to{" "}
                  <span className="font-medium text-foreground">{updateTarget?.invitation.email}</span>
                  . The previous link will stop working.
                </>
              ) : (
                <>
                  Set a new expiry for{" "}
                  <span className="font-medium text-foreground">{updateTarget?.invitation.email}</span>
                  . The existing invite link stays the same. They will not get another email.
                </>
              )
            }
          />
          <TeamDialogBody>
            <div className="space-y-2">
              <Label htmlFor="invitation-expiration-days">Valid for (days)</Label>
              <Input
                id="invitation-expiration-days"
                type="number"
                min={1}
                max={30}
                value={expirationDays}
                onChange={(e) => setExpirationDays(Number(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">Between 1 and 30 days from now.</p>
            </div>
          </TeamDialogBody>
          <TeamDialogFooter>
            <Button variant="outline" onClick={() => setUpdateTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={handleUpdate}
              loading={updateInvitation.isPending}
              loadingText={updateTarget?.action === "resend" ? "Resending..." : "Saving..."}
            >
              {updateTarget?.action === "resend" ? "Resend invitation" : "Save expiry"}
            </Button>
          </TeamDialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
