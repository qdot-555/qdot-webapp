"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Building2,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Plus,
  ArrowUpRight,
  ArrowDownLeft,
  UserCheck,
  Info,
  Mail,
  Send,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { staggerContainer, staggerItem } from "@/lib/animations";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { canManageCollaborators, OrgMembershipRole } from "@/lib/auth/roles";

// ============================================================================
// Types
// ============================================================================

interface PartnerOrg {
  id: string;
  name: string;
  organizationCode: string;
  orgIdentifier: string;
  logoUrl: string | null;
}

interface UserProfileLite {
  userId: string;
  displayName: string | null;
  email: string | null;
  avatarUrl: string | null;
}

interface OrgDelegationLinkDTO {
  id: string;
  sourceOrgId: string;
  targetOrgId: string;
  status: "pending" | "approved" | "revoked";
  direction: "outgoing" | "incoming";
  partnerOrg: PartnerOrg;
  requestedBy: UserProfileLite | null;
  approvedBy: UserProfileLite | null;
  approvedAt: string | null;
  createdAt: string;
  delegatedTasks?: Array<{ id: string; title: string; status: string }>;
}

interface PendingEmailInvitation {
  id: string;
  email: string;
  role: string;
  status: string;
  invitationUrl?: string;
  expiresAt?: string;
  createdAt?: string;
}

interface CollaboratorsTabProps {
  orgId: string;
  currentUserRole?: string | null;
}

// ============================================================================
// Fetchers
// ============================================================================

async function fetchDelegationData(orgId: string): Promise<{
  links: OrgDelegationLinkDTO[];
  pendingEmailInvitations: PendingEmailInvitation[];
}> {
  const res = await fetch(`/api/organizations/${orgId}/delegation-links`);
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load collaborators");
  return {
    links: data.links ?? [],
    pendingEmailInvitations: data.pendingEmailInvitations ?? [],
  };
}

// ============================================================================
// Invite Collaborator Dialog (Email Driven)
// ============================================================================

function InviteCollaboratorDialog({
  open,
  onOpenChange,
  orgId,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orgId: string;
  onSuccess: () => void;
}) {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      toast.error("Please enter a valid email address");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/organizations/${orgId}/delegation-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to send collaboration invitation");
      }
      toast.success(data.message || `Collaboration invitation sent to ${cleanEmail}`);
      setEmail("");
      onOpenChange(false);
      onSuccess();
    } catch (err: any) {
      toast.error(err.message || "Failed to send invitation");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Mail className="h-5 w-5 text-primary" />
            Add Collaborator
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground pt-1">
            Enter the email address of the partner or team you want to collaborate with. They will receive an invitation to connect securely.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSendInvite} className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="collaborator-email-input" className="text-xs font-medium">
              Email address
            </Label>
            <Input
              id="collaborator-email-input"
              type="email"
              placeholder="partner@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="text-sm"
              autoFocus
              required
            />
            <p className="text-[11px] text-muted-foreground">
              If the recipient already has a Qdot account, they can accept from their organization settings. If they are new, they will receive a registration link.
            </p>
          </div>

          <DialogFooter className="pt-2 gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting || !email.trim()}
              className="gap-2"
            >
              {submitting ? (
                <>
                  <LoadingSpinner size="sm" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Send Invitation
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Delegate Task to Partner Dialog
// ============================================================================

function DelegateTaskToPartnerDialog({
  open,
  onOpenChange,
  orgId,
  partnerLink,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orgId: string;
  partnerLink: OrgDelegationLinkDTO | null;
  onSuccess: () => void;
}) {
  const [taskSearch, setTaskSearch] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { data: orgTasks = [], isLoading: isLoadingTasks } = useQuery({
    queryKey: ["org-tasks", orgId],
    queryFn: async () => {
      const res = await fetch(`/api/organizations/${orgId}/tasks`);
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load tasks");
      return (data.tasks || []) as Array<{
        id: string;
        title: string;
        priority: string;
        boardName?: string;
        columnName?: string;
      }>;
    },
    enabled: open && Boolean(orgId),
    staleTime: 5_000,
  });

  const filteredTasks = orgTasks.filter((t) => {
    const q = taskSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      t.title.toLowerCase().includes(q) ||
      (t.boardName && t.boardName.toLowerCase().includes(q))
    );
  });

  const handleDelegate = async () => {
    if (!selectedTaskId || !partnerLink) return;
    try {
      setSubmitting(true);
      const res = await fetch(`/api/tasks/${selectedTaskId}/delegations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetOrgId: partnerLink.partnerOrg.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to delegate task");
      toast.success(`Delegation sent to ${partnerLink.partnerOrg.name}. It becomes active when they accept it.`);
      onOpenChange(false);
      setSelectedTaskId(null);
      setTaskSearch("");
      onSuccess();
    } catch (err: any) {
      toast.error(err.message || "Failed to delegate task");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            Delegate Task to {partnerLink?.partnerOrg.name || "Partner"}
          </DialogTitle>
          <DialogDescription>
            Select a task from your organization to collaborate on with {partnerLink?.partnerOrg.name}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search tasks..."
              value={taskSearch}
              onChange={(e) => setTaskSearch(e.target.value)}
              className="pl-9 text-sm"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Available Tasks
            </Label>

            {isLoadingTasks ? (
              <div className="p-4 space-y-2">
                <Skeleton className="h-10 w-full rounded-lg" />
                <Skeleton className="h-10 w-full rounded-lg" />
              </div>
            ) : filteredTasks.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground border border-dashed rounded-lg">
                {taskSearch ? "No matching tasks found." : "No tasks available to delegate."}
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {filteredTasks.map((t) => {
                  const isSelected = selectedTaskId === t.id;
                  return (
                    <div
                      key={t.id}
                      onClick={() => setSelectedTaskId(t.id)}
                      className={`p-3 rounded-lg border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                        isSelected
                          ? "border-primary bg-primary/5 ring-1 ring-primary"
                          : "border-border/70 hover:bg-muted/40"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{t.title}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {t.boardName ? `${t.boardName} • ` : ""}
                          {t.columnName || "To Do"}
                        </p>
                      </div>
                      <Badge variant="secondary" className="capitalize text-[10px] shrink-0">
                        {t.priority || "medium"}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleDelegate}
            disabled={!selectedTaskId || submitting}
            className="gap-2"
          >
            {submitting ? (
              <>
                <LoadingSpinner className="h-4 w-4" />
                Delegating...
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Delegate Task
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Main Collaborators Tab
// ============================================================================

export default function CollaboratorsTab({ orgId, currentUserRole }: CollaboratorsTabProps) {
  const queryClient = useQueryClient();
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [delegatingPartnerLink, setDelegatingPartnerLink] = useState<OrgDelegationLinkDTO | null>(null);
  const [disconnectingLink, setDisconnectingLink] = useState<OrgDelegationLinkDTO | null>(null);
  const [submittingAction, setSubmittingAction] = useState(false);

  const canEdit = currentUserRole
    ? canManageCollaborators(currentUserRole as OrgMembershipRole)
    : true;

  const { data, isLoading, error } = useQuery({
    queryKey: ["org-delegation-data", orgId],
    queryFn: () => fetchDelegationData(orgId),
    enabled: Boolean(orgId),
  });

  const links = data?.links ?? [];
  const pendingEmailInvites = data?.pendingEmailInvitations ?? [];

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["org-delegation-data", orgId] }),
      queryClient.invalidateQueries({ queryKey: ["collaborators", orgId] }),
      queryClient.invalidateQueries({ queryKey: ["org-tasks", orgId] }),
    ]);
  };

  const incomingPending = links.filter((l) => l.direction === "incoming" && l.status === "pending");
  const outgoingPending = links.filter((l) => l.direction === "outgoing" && l.status === "pending");
  const approvedLinks = links.filter((l) => l.status === "approved");

  const handleAcceptIncoming = async (linkId: string) => {
    setSubmittingAction(true);
    try {
      const res = await fetch(`/api/organizations/${orgId}/delegation-links/${linkId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "approved" }),
      });
      const resData = await res.json();
      if (!res.ok || !resData.ok) throw new Error(resData.error || "Failed to accept collaboration");
      toast.success("Organization collaboration accepted");
      await invalidate();
    } catch (err: any) {
      toast.error(err.message || "Failed to accept");
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleDeclineOrRevoke = async (linkId: string) => {
    setSubmittingAction(true);
    try {
      const res = await fetch(`/api/organizations/${orgId}/delegation-links/${linkId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "revoked" }),
      });
      const resData = await res.json();
      if (!res.ok || !resData.ok) throw new Error(resData.error || "Failed to update collaborator");
      toast.success("Collaborator relationship updated");
      setDisconnectingLink(null);
      await invalidate();
    } catch (err: any) {
      toast.error(err.message || "Failed to update");
    } finally {
      setSubmittingAction(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-4 rounded-xl border border-border/60 p-4">
            <Skeleton className="h-10 w-10 rounded-md" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-56" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-destructive">
        <AlertCircle className="h-5 w-5 shrink-0" />
        <p className="text-sm">Failed to load collaborator organizations. Please try again.</p>
      </div>
    );
  }

  const hasAnyEntries =
    approvedLinks.length > 0 ||
    incomingPending.length > 0 ||
    outgoingPending.length > 0 ||
    pendingEmailInvites.length > 0;

  return (
    <div className="space-y-6">
      {/* Information Banner */}
      <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 flex items-start gap-3">
        <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" />
        <div className="text-xs text-muted-foreground space-y-1">
          <p className="font-semibold text-foreground">
            Organization-to-Organization Collaboration
          </p>
          <p>
            Connect with partner organizations to collaborate on tasks. Adding a collaborator does not grant workspace membership or access to unrelated tasks.
          </p>
        </div>
      </div>

      {/* Header & Add Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Collaborators</h3>
          <p className="text-xs text-muted-foreground">
            {approvedLinks.length > 0
              ? `${approvedLinks.length} connected organization${approvedLinks.length !== 1 ? "s" : ""}`
              : "No collaborators yet"}
          </p>
        </div>
        {canEdit && (
          <Button
            type="button"
            size="sm"
            onClick={() => setShowInviteDialog(true)}
            className="gap-2"
          >
            <Plus className="h-4 w-4" />
            Add Collaborator
          </Button>
        )}
      </div>

      {/* 1. Incoming Collaboration Requests */}
      {incomingPending.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <ArrowDownLeft className="h-4 w-4 text-amber-500" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Incoming Collaboration Requests ({incomingPending.length})
            </h4>
          </div>

          <div className="space-y-2">
            {incomingPending.map((link) => (
              <div
                key={link.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 transition-all"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <Avatar className="h-10 w-10 rounded-lg border border-border/70 shrink-0">
                    {link.partnerOrg.logoUrl ? <AvatarImage src={link.partnerOrg.logoUrl} /> : null}
                    <AvatarFallback className="rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold text-xs">
                      {link.partnerOrg.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-foreground truncate">
                        {link.partnerOrg.name}
                      </span>
                      <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/30 bg-amber-500/10">
                        Incoming Request
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {link.requestedBy?.displayName || link.requestedBy?.email || "An administrator"} wants to establish a collaborator connection.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={submittingAction || !canEdit}
                    onClick={() => handleDeclineOrRevoke(link.id)}
                    className="text-xs"
                  >
                    Decline
                  </Button>
                  <Button
                    size="sm"
                    disabled={submittingAction || !canEdit}
                    onClick={() => handleAcceptIncoming(link.id)}
                    className="text-xs bg-primary text-primary-foreground gap-1.5"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Accept Collaboration
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. Outgoing Pending Requests & Email Invites */}
      {(outgoingPending.length > 0 || pendingEmailInvites.length > 0) && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Outgoing Pending Invitations ({outgoingPending.length + pendingEmailInvites.length})
            </h4>
          </div>

          <div className="space-y-2">
            {outgoingPending.map((link) => (
              <div
                key={link.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-border/60 bg-muted/20"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar className="h-10 w-10 rounded-lg border border-border/70 shrink-0">
                    {link.partnerOrg.logoUrl ? <AvatarImage src={link.partnerOrg.logoUrl} /> : null}
                    <AvatarFallback className="rounded-lg bg-muted text-xs font-bold">
                      {link.partnerOrg.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-foreground truncate">
                        {link.partnerOrg.name}
                      </span>
                      <Badge variant="outline" className="text-[10px] text-muted-foreground">
                        Awaiting Acceptance
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Sent by {link.requestedBy?.displayName || link.requestedBy?.email || "you"}
                    </p>
                  </div>
                </div>

                {canEdit && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={submittingAction}
                    onClick={() => handleDeclineOrRevoke(link.id)}
                    className="text-xs text-muted-foreground hover:text-destructive shrink-0"
                  >
                    Cancel Invitation
                  </Button>
                )}
              </div>
            ))}

            {pendingEmailInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-border/60 bg-muted/20"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-foreground truncate">
                        {inv.email}
                      </span>
                      <Badge variant="outline" className="text-[10px] text-muted-foreground">
                        Email Invitation Sent
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Collaborator invitation link sent &bull; Pending registration / acceptance
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Connected Collaborator Organizations */}
      {!hasAnyEntries ? (
        <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-6 py-12 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <Building2 className="h-6 w-6 text-muted-foreground" />
          </div>
          <h3 className="text-base font-semibold mb-1">No collaborators yet</h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mb-4">
            Connect partner organization workspaces to collaborate on tasks. Adding a collaborator does not grant access to your tasks until a task is explicitly delegated.
          </p>
          {canEdit && (
            <Button
              type="button"
              size="sm"
              onClick={() => setShowInviteDialog(true)}
              className="gap-2"
            >
              <Plus className="h-4 w-4" />
              Add Collaborator
            </Button>
          )}
        </div>
      ) : approvedLinks.length > 0 ? (
        <div className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Connected Organizations
          </h4>

          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="space-y-3"
          >
            {approvedLinks.map((link) => {
              const approverName =
                link.approvedBy?.displayName || link.approvedBy?.email || "Authorized Representative";
              const establishedDate = link.approvedAt
                ? new Date(link.approvedAt).toLocaleDateString()
                : new Date(link.createdAt).toLocaleDateString();

              return (
                <motion.div
                  key={link.id}
                  variants={staggerItem}
                  className="rounded-xl border border-border/60 bg-card p-4 transition-all hover:bg-muted/30 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-4 min-w-0">
                      <Avatar className="h-11 w-11 rounded-lg border border-border/70 shrink-0">
                        {link.partnerOrg.logoUrl ? <AvatarImage src={link.partnerOrg.logoUrl} /> : null}
                        <AvatarFallback className="rounded-lg bg-primary/10 text-primary font-bold text-sm">
                          {link.partnerOrg.name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>

                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-foreground truncate">
                            {link.partnerOrg.name}
                          </span>
                          <Badge
                            variant="secondary"
                            className="text-[10px] bg-emerald-500/10 text-emerald-600 border-emerald-500/20 font-medium"
                          >
                            <CheckCircle2 className="mr-1 h-3 w-3 text-emerald-600" />
                            Connected
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-y-0.5 gap-x-3 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <UserCheck className="h-3 w-3 text-muted-foreground" />
                            Relationship established by <span className="font-medium text-foreground">{approverName}</span>
                          </span>
                          <span>&bull;</span>
                          <span>Connected {establishedDate}</span>
                        </div>
                      </div>
                    </div>

                    {canEdit && (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs gap-1.5"
                          onClick={() => setDelegatingPartnerLink(link)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Task
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs text-muted-foreground hover:text-destructive hover:border-destructive/40"
                          onClick={() => setDisconnectingLink(link)}
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                          Remove Collaborator
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Delegated Tasks List */}
                  <div className="mt-3 pt-3 border-t border-border/40 space-y-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Tasks
                    </span>
                    {link.delegatedTasks && link.delegatedTasks.length > 0 ? (
                      <ul className="space-y-1 pl-1">
                        {link.delegatedTasks.map((t) => (
                          <li key={t.id} className="text-xs flex items-center gap-2 text-foreground">
                            <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                            <span className="font-medium truncate">{t.title}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted-foreground italic">No tasks delegated to this partner yet</p>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        </div>
      ) : null}

      {/* Delegate Task to Partner Dialog */}
      <DelegateTaskToPartnerDialog
        open={!!delegatingPartnerLink}
        onOpenChange={(open) => !open && setDelegatingPartnerLink(null)}
        orgId={orgId}
        partnerLink={delegatingPartnerLink}
        onSuccess={invalidate}
      />

      {/* Invite Collaborator Dialog */}
      <InviteCollaboratorDialog
        open={showInviteDialog}
        onOpenChange={setShowInviteDialog}
        orgId={orgId}
        onSuccess={invalidate}
      />

      {/* Disconnect / Remove Collaborator Dialog */}
      <Dialog
        open={!!disconnectingLink}
        onOpenChange={(open) => !open && setDisconnectingLink(null)}
      >
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              Remove Collaborator Organization
            </DialogTitle>
            <DialogDescription className="pt-2">
              Are you sure you want to remove{" "}
              <span className="font-semibold text-foreground">
                {disconnectingLink?.partnerOrg.name}
              </span>{" "}
              as an authorized collaborator organization?
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-1 text-xs text-muted-foreground">
            <p className="font-medium text-amber-800 dark:text-amber-300">Important:</p>
            <p>
              Removing this organization will revoke partner eligibility. You will no longer be able to delegate new tasks to each other until a new connection is established.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              disabled={submittingAction}
              onClick={() => setDisconnectingLink(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={submittingAction}
              onClick={() => disconnectingLink && handleDeclineOrRevoke(disconnectingLink.id)}
            >
              {submittingAction ? (
                <>
                  <LoadingSpinner size="sm" className="mr-2" />
                  Removing…
                </>
              ) : (
                "Remove Collaborator"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
