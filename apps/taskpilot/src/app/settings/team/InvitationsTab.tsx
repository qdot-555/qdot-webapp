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
  Check,
  Loader2,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { staggerContainer, staggerItem, fadeInScale } from "@/lib/animations";
import {
  useOrganizationInvitations,
  useCancelInvitation,
  type Invitation,
} from "@/lib/hooks/useInvitations";
import { useOrganization } from "@/lib/hooks/useWorkspaces";
import InviteMemberDialog from "./InviteMemberDialog";
import { toast } from "sonner";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

// ============================================================================
// Sub-components
// ============================================================================

const statusConfig: Record<string, { label: string; color: string }> = {
  pending: { label: "Pending", color: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400" },
  accepted: { label: "Accepted", color: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" },
  declined: { label: "Declined", color: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" },
  expired: { label: "Expired", color: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400" },
  revoked: { label: "Revoked", color: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400" },
};

interface InvitationRowProps {
  invitation: Invitation;
  onCancel: (inv: Invitation) => void;
  onCopyLink: (inv: Invitation) => void;
}

function InvitationRow({ invitation, onCancel, onCopyLink }: InvitationRowProps) {
  const status = statusConfig[invitation.status] || statusConfig.pending;
  const isPending = invitation.status === "pending";
  const expiresAt = new Date(invitation.expiresAt);
  const isExpired = expiresAt < new Date();

  return (
    <motion.div
      variants={staggerItem}
      className="flex items-center justify-between gap-4 rounded-lg border p-4 bg-card hover:bg-accent/30 transition-colors"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Mail className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium truncate">{invitation.email}</span>
            <Badge variant="outline" className={cn("shrink-0", status.color)}>
              {isExpired && isPending ? "Expired" : status.label}
            </Badge>
            <Badge variant="outline" className="shrink-0 capitalize">
              {invitation.role}
            </Badge>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="h-3 w-3" />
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
            <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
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
    </motion.div>
  );
}

function InvitationsSkeleton() {
  return (
    <div className="space-y-3">
      {[1, 2].map((i) => (
        <div key={i} className="flex items-center justify-between gap-4 rounded-lg border p-4">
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

function EmptyInvitations({ onInvite }: { onInvite: () => void }) {
  return (
    <motion.div
      variants={fadeInScale}
      initial="hidden"
      animate="visible"
      className="flex flex-col items-center justify-center py-12 text-center"
    >
      <div className="rounded-full bg-muted p-4 mb-4">
        <Mail className="h-8 w-8 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold mb-2">No pending invitations</h3>
      <p className="text-muted-foreground mb-6 max-w-sm">
        Invite team members to collaborate on your organization&apos;s workspaces.
      </p>
      <Button onClick={onInvite}>
        <Plus className="mr-2 h-4 w-4" />
        Invite member
      </Button>
    </motion.div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

interface InvitationsTabProps {
  orgId: string;
}

export default function InvitationsTab({ orgId }: InvitationsTabProps) {
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [invitationToCancel, setInvitationToCancel] = useState<Invitation | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedOrgLink, setCopiedOrgLink] = useState(false);

  const { data, isLoading, refetch } = useOrganizationInvitations(orgId);
  const { data: orgData } = useOrganization(orgId);
  const cancelInvitation = useCancelInvitation(orgId);

  const invitations: Invitation[] = data?.invitations || [];
  const pendingInvitations = invitations.filter((i) => i.status === "pending");

  // Deep link for organization
  const deepLink = orgData?.organization?.deepLink;
  const deepLinkUrl = deepLink ? `${window.location.origin}${deepLink}` : null;

  const handleCopyLink = async (invitation: Invitation) => {
    const url = `${window.location.origin}/invite/${(invitation as unknown as { token: string }).token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(invitation.id);
    toast.success("Invite link copied!");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCopyOrgLink = async () => {
    if (!deepLinkUrl) return;
    await navigator.clipboard.writeText(deepLinkUrl);
    setCopiedOrgLink(true);
    toast.success("Organization link copied! Share with existing members to switch workspaces.");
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
      {/* Header */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            {pendingInvitations.length} pending invitation{pendingInvitations.length !== 1 ? "s" : ""}
          </p>
        </div>
        <div className="flex gap-2">
          {deepLinkUrl && (
            <TooltipProvider delayDuration={300}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCopyOrgLink}
                    className={cn(copiedOrgLink && "text-green-600 border-green-600")}
                  >
                    {copiedOrgLink ? (
                      <>
                        <Check className="mr-2 h-4 w-4" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Link2 className="mr-2 h-4 w-4" />
                        Share Org Link
                      </>
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="text-xs">Copy shareable link for existing members</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setShowInviteDialog(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Invite member
          </Button>
        </div>
      </div>

      {/* Invitations List */}
      {invitations.length === 0 ? (
        <EmptyInvitations onInvite={() => setShowInviteDialog(true)} />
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

      {/* Invite Dialog */}
      <InviteMemberDialog
        orgId={orgId}
        open={showInviteDialog}
        onOpenChange={setShowInviteDialog}
      />

      {/* Cancel Confirmation Dialog */}
      <Dialog open={!!invitationToCancel} onOpenChange={() => setInvitationToCancel(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke invitation?</DialogTitle>
            <DialogDescription>
              Are you sure you want to revoke the invitation for{" "}
              <span className="font-medium text-foreground">
                {invitationToCancel?.email}
              </span>
              ? They won&apos;t be able to join using this invite link.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInvitationToCancel(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleCancel}
              disabled={cancelInvitation.isPending}
            >
              {cancelInvitation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Revoke
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

