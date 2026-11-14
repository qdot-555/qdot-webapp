"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Plus,
  X,
  Check,
  RefreshCw,
  AlertTriangle,
  Mail,
  Clock,
  Handshake,
  Hourglass,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { collaborationPartnerHref } from "@/lib/tasks/collaboration-links";
import { TaskCollaborations } from "./TaskCollaborations";
import { ReasonDialog } from "./ReasonDialog";
import type {
  TaskDelegationDTO,
  DelegationRelationshipContext,
} from "@/components/board/board-types";

/** An email invitation sent from this task to someone without an organization yet. */
type PendingTaskInvitation = { id: string; email: string; createdAt: string; expiresAt: string | null };

interface TaskDelegationManagerProps {
  taskId: string;
  readOnly?: boolean;
  onDelegationChange?: () => void;
  className?: string;
}

export function TaskDelegationManager({
  taskId,
  readOnly = false,
  onDelegationChange,
  className,
}: TaskDelegationManagerProps) {
  const [loading, setLoading] = useState(true);
  const [delegations, setDelegations] = useState<TaskDelegationDTO[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<PendingTaskInvitation[]>([]);
  const [meta, setMeta] = useState<DelegationRelationshipContext | null>(null);

  // Dialog States
  const [delegateDialogOpen, setDelegateDialogOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState<string>("");
  const [submittingDelegate, setSubmittingDelegate] = useState(false);

  // Revoke Dialog State
  const [revokeTarget, setRevokeTarget] = useState<TaskDelegationDTO | null>(null);
  const [submittingRevoke, setSubmittingRevoke] = useState(false);
  const [cancelInvitation, setCancelInvitation] = useState<PendingTaskInvitation | null>(null);
  // Collaborations end with a reason both organizations see: stop / withdraw / decline.
  const [endTarget, setEndTarget] = useState<{ delegation: TaskDelegationDTO; kind: "stop" | "decline" } | null>(null);

  // Fetch privacy-scoped delegations and relationship context
  const loadDelegations = async (signal?: AbortSignal) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/tasks/${taskId}/delegations`, {
        credentials: "include",
        signal,
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to load delegations");
      }
      setDelegations(data.delegations || []);
      setPendingInvitations(data.pendingInvitations || []);
      const candidateOrgs = data.candidateOrgs || [];
      setMeta({
        relationship: data.relationship,
        callerOrgId: data.callerOrgId,
        canDelegate: Boolean(data.canDelegate),
        canTerminate: Boolean(data.canTerminate),
        candidateOrgs,
        isCollaborationTask: Boolean(data.isCollaborationTask),
      });
    } catch (err: any) {
      // The panel closed before the answer came: not an error.
      if (err?.name === "AbortError" || signal?.aborted) return;
      console.error("[TaskDelegationManager] Load error:", err);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    if (!taskId) return;
    const request = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches from the API; loading is shown while the request is out
    void loadDelegations(request.signal);
    return () => request.abort();
  }, [taskId]);

  const callerOrgId = meta?.callerOrgId;
  const isOwner = meta?.relationship === "OWNER";

  // Incoming parent delegation (delegated to caller's org)
  const incomingDelegation = callerOrgId
    ? delegations.find((d) => d.delegatedToOrgId === callerOrgId)
    : null;

  // Outgoing child delegations: active ones, then those still waiting for an answer
  const isOwnOutgoing = (d: TaskDelegationDTO) =>
    isOwner ? d.parentDelegationId === null : Boolean(callerOrgId && d.delegatedByOrgId === callerOrgId);
  const activeOutgoing = delegations.filter((d) => d.status === "active" && isOwnOutgoing(d));
  const pendingOutgoing = delegations.filter((d) => d.status === "pending" && isOwnOutgoing(d));

  // Action: Accept incoming delegation
  const handleAccept = async (delegationId: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/tasks/${taskId}/delegations/${delegationId}/accept`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to accept delegation");
      toast.success(isCollaborationTask ? "Invitation accepted" : "Delegation accepted");
      await loadDelegations();
      onDelegationChange?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to accept delegation");
    } finally {
      setLoading(false);
    }
  };

  // Action: Decline incoming delegation
  const handleDecline = async (delegationId: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/tasks/${taskId}/delegations/${delegationId}/decline`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to decline delegation");
      toast.success(isCollaborationTask ? "Invitation declined" : "Delegation declined");
      await loadDelegations();
      onDelegationChange?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to decline delegation");
    } finally {
      setLoading(false);
    }
  };

  // Action: Revoke an outgoing delegation
  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    try {
      setSubmittingRevoke(true);
      const res = await fetch(`/api/tasks/${taskId}/delegations/${revokeTarget.id}/revoke`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to revoke delegation");
      toast.success(revokeTarget.status === "pending" ? "Invitation cancelled" : "Collaborator access revoked");
      setRevokeTarget(null);
      await loadDelegations();
      onDelegationChange?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to revoke delegation");
    } finally {
      setSubmittingRevoke(false);
    }
  };

  // Action: stop / withdraw (either side) or decline (partner) a collaboration, with a reason
  const handleEndCollaboration = async (reason: string) => {
    if (!endTarget) return;
    const { delegation, kind } = endTarget;
    try {
      const res = await fetch(`/api/tasks/${taskId}/delegations/${delegation.id}/${kind === "decline" ? "decline" : "revoke"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update the collaboration");
      toast.success(kind === "decline" ? "Collaboration declined" : "Collaboration stopped");
      setEndTarget(null);
      await loadDelegations();
      onDelegationChange?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to update the collaboration");
    }
  };

  // Action: Cancel an email invitation sent from this task
  const handleConfirmCancelInvitation = async () => {
    if (!cancelInvitation || !callerOrgId) return;
    try {
      setSubmittingRevoke(true);
      const res = await fetch(`/api/organizations/${callerOrgId}/invitations/${cancelInvitation.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to cancel invitation");
      toast.success("Invitation cancelled");
      setCancelInvitation(null);
      await loadDelegations();
      onDelegationChange?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to cancel invitation");
    } finally {
      setSubmittingRevoke(false);
    }
  };

  // Action: invite a new partner by email (connected partners are collaborated with instead)
  const handleCreateDelegation = async () => {
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!cleanEmail) {
      toast.error("Please enter a valid email address");
      return;
    }
    if (!callerOrgId) {
      toast.error("Organization context not resolved");
      return;
    }
    try {
      setSubmittingDelegate(true);
      // One request: the server sends the invitation and, when it can, the task with it. The
      // reply never says which organization the address belongs to.
      const linkRes = await fetch(`/api/organizations/${callerOrgId}/delegation-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: cleanEmail, taskId }),
      });
      const linkData = await linkRes.json();
      if (!linkRes.ok || !linkData.ok) {
        throw new Error(linkData.error || "Failed to send collaboration invite");
      }
      toast.success(
        linkData.taskShared
          ? `Invitation sent to ${cleanEmail}. The task is shared when they accept.`
          : `Invitation sent to ${cleanEmail}. Once you are connected, you can delegate this task to them.`
      );

      setDelegateDialogOpen(false);
      setInviteEmail("");
      await loadDelegations();
      onDelegationChange?.();
    } catch (err: any) {
      toast.error(err.message || "Failed to invite collaborator");
    } finally {
      setSubmittingDelegate(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
        <RefreshCw className="h-3 w-3 animate-spin" />
        Loading collaborators...
      </div>
    );
  }

  const isCollaborationTask = Boolean(meta?.isCollaborationTask);

  // The delegating side of a collaboration task already has it as a 🤝 chip on its original
  // (with stop, hand over and the rest there): nothing to repeat here. The partner keeps its
  // "Delegated by" box and, through TaskCollaborations, its own collaborations further down.
  if (isCollaborationTask && !incomingDelegation) return null;

  return (
    <div className={cn("space-y-3 pt-2", className)}>
      <div className="flex items-center gap-2">
        <Building2 className="h-4 w-4 text-muted-foreground" />
        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Collaboration
        </h4>
      </div>

      {/* Immediate Delegator Context (if incoming delegation) */}
      {incomingDelegation && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground bg-muted/30 rounded-lg p-2.5 border border-border/60">
          <div>
            {isCollaborationTask ? "Shared by " : "Delegated by: "}
            {incomingDelegation.status === "active" ? (
              <Link
                href={collaborationPartnerHref(incomingDelegation.delegatedByOrgId)}
                className="font-semibold text-foreground underline-offset-2 hover:underline"
                aria-label={`Open collaboration with ${incomingDelegation.delegatedByOrgName || "the delegating organization"}`}
              >
                {incomingDelegation.delegatedByOrgName || "Partner Organization"}
              </Link>
            ) : (
              <span className="font-semibold text-foreground">
                {incomingDelegation.delegatedByOrgName || "Partner Organization"}
              </span>
            )}
          </div>
          {isCollaborationTask && incomingDelegation.status === "active" && !readOnly && (
            <Button
              size="sm"
              variant="outline"
              className="h-6 text-xs text-destructive hover:bg-destructive/10 px-2"
              onClick={() => setEndTarget({ delegation: incomingDelegation, kind: "stop" })}
            >
              Stop collaboration
            </Button>
          )}
          {incomingDelegation.status === "pending" && !readOnly && (
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                className="h-6 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1 px-2"
                onClick={() => handleAccept(incomingDelegation.id)}
              >
                <Check className="h-3 w-3" />
                Accept
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-6 text-xs text-destructive hover:bg-destructive/10 gap-1 px-2"
                onClick={() =>
                  isCollaborationTask
                    ? setEndTarget({ delegation: incomingDelegation, kind: "decline" })
                    : handleDecline(incomingDelegation.id)
                }
              >
                <X className="h-3 w-3" />
                Decline
              </Button>
            </div>
          )}
        </div>
      )}

      {isCollaborationTask && incomingDelegation?.waitingNote && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.07] p-2.5 text-xs">
          <Hourglass className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden />
          <span>
            <span className="font-semibold">Waiting on:</span> {incomingDelegation.waitingNote}
          </span>
        </div>
      )}

      <TaskCollaborations taskId={taskId} readOnly={readOnly} onChange={onDelegationChange} />

      {/* Collaborators List & Action (left out when it would be an empty heading, e.g. a partner's
          collaboration task: its own collaborations are listed above) */}
      {(activeOutgoing.length > 0 ||
        pendingOutgoing.length > 0 ||
        pendingInvitations.length > 0 ||
        (!readOnly && meta?.canDelegate) ||
        !incomingDelegation) && (
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Collaborators</span>
        <div className="flex flex-wrap items-center gap-2">
          {activeOutgoing.map((d) => (
            <Badge
              key={d.id}
              variant="secondary"
              className="h-8 gap-1.5 pl-2.5 pr-1.5 text-xs font-medium bg-muted/60 hover:bg-muted border border-border/70"
            >
              {isCollaborationTask ? (
                <Handshake className="h-3.5 w-3.5 text-muted-foreground" />
              ) : (
                <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
              )}
              <Link
                href={collaborationPartnerHref(d.delegatedToOrgId)}
                className="underline-offset-2 hover:underline"
                aria-label={`Open collaboration with ${d.delegatedToOrgName || "partner organization"}`}
              >
                {d.delegatedToOrgName || "Partner"}
              </Link>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => (isCollaborationTask ? setEndTarget({ delegation: d, kind: "stop" }) : setRevokeTarget(d))}
                  className="ml-1 rounded-sm p-0.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                  aria-label={`Remove ${d.delegatedToOrgName}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </Badge>
          ))}

          {pendingOutgoing.map((d) => (
            <Badge
              key={d.id}
              variant="secondary"
              className="h-8 gap-1.5 pl-2.5 pr-1.5 text-xs font-medium bg-amber-500/10 border border-amber-500/30 text-foreground"
              data-testid="pending-delegation-chip"
            >
              <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{d.delegatedToOrgName || "Invited organization"}</span>
              <span className="inline-flex items-center gap-1 rounded-sm bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                <Clock className="h-3 w-3" />
                Invitation pending
              </span>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => (isCollaborationTask ? setEndTarget({ delegation: d, kind: "stop" }) : setRevokeTarget(d))}
                  className="ml-1 rounded-sm p-0.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                  aria-label={`Cancel invitation to ${d.delegatedToOrgName || "invited organization"}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </Badge>
          ))}

          {pendingInvitations.map((inv) => (
            <Badge
              key={inv.id}
              variant="secondary"
              className="h-8 gap-1.5 pl-2.5 pr-1.5 text-xs font-medium bg-amber-500/10 border border-amber-500/30 text-foreground"
              data-testid="pending-invitation-chip"
            >
              <Mail className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{inv.email}</span>
              <span className="inline-flex items-center gap-1 rounded-sm bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                <Clock className="h-3 w-3" />
                Invitation pending
              </span>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setCancelInvitation(inv)}
                  className="ml-1 rounded-sm p-0.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                  aria-label={`Cancel invitation to ${inv.email}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </Badge>
          ))}

          {!readOnly && meta?.canDelegate && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs gap-1 border-dashed"
              onClick={() => setDelegateDialogOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              Invite a new partner by email
            </Button>
          )}

          {!incomingDelegation &&
            activeOutgoing.length === 0 &&
            pendingOutgoing.length === 0 &&
            pendingInvitations.length === 0 &&
            !meta?.canDelegate && (
            <span className="text-xs text-muted-foreground italic">No external collaborators</span>
          )}
        </div>
      </div>
      )}

      {/* DIALOG 1: Add Collaborator Dialog */}
      <Dialog open={delegateDialogOpen} onOpenChange={setDelegateDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite a new partner</DialogTitle>
            <DialogDescription>
              Invite an organization that is not your partner yet. For a partner you are already connected
              with, use Collaborate.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label htmlFor="partner-email-input" className="text-xs font-medium">
                Collaborator Email Address
              </label>
              <input
                id="partner-email-input"
                type="email"
                placeholder="partner@company.com"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                autoFocus
              />
              <p className="text-[11px] text-muted-foreground pt-1">
                They will receive one invitation for the partnership and this task. The task is shared with them when they accept.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDelegateDialogOpen(false)}
              disabled={submittingDelegate}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleCreateDelegation}
              disabled={
                submittingDelegate ||
                !inviteEmail.trim()
              }
            >
              {submittingDelegate ? "Processing..." : "Send Invite & Delegate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG 2: Revoke Collaborator Dialog */}
      <Dialog open={Boolean(revokeTarget)} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              {revokeTarget?.status === "pending" ? "Cancel Invitation" : "Remove Collaborator"}
            </DialogTitle>
            <DialogDescription>
              {revokeTarget?.status === "pending" ? (
                <>
                  Cancel the invitation to{" "}
                  <strong>{revokeTarget?.delegatedToOrgName || "the invited organization"}</strong>? They will no
                  longer be able to accept this task.
                </>
              ) : (
                <>
                  Are you sure you want to revoke access to this task for{" "}
                  <strong>{revokeTarget?.delegatedToOrgName || "this collaborator"}</strong>?
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRevokeTarget(null)}
              disabled={submittingRevoke}
            >
              {revokeTarget?.status === "pending" ? "Keep" : "Cancel"}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleConfirmRevoke}
              disabled={submittingRevoke}
            >
              {submittingRevoke
                ? "Removing..."
                : revokeTarget?.status === "pending"
                  ? "Cancel Invitation"
                  : "Revoke Access"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIALOG: end a collaboration (stop / withdraw / decline), with a reason */}
      <ReasonDialog
        open={Boolean(endTarget)}
        onOpenChange={(open) => !open && setEndTarget(null)}
        title={endTarget?.kind === "decline" ? "Decline collaboration" : endTarget?.delegation.status === "active" ? "Stop collaboration" : "Withdraw collaboration"}
        description={
          endTarget?.kind === "decline"
            ? "Say why you are declining. The organization that invited you will see it."
            : "Say why you are ending this collaboration. The other organization will see it."
        }
        confirmLabel={endTarget?.kind === "decline" ? "Decline" : endTarget?.delegation.status === "active" ? "Stop collaboration" : "Withdraw"}
        onConfirm={handleEndCollaboration}
      />

      {/* DIALOG 3: Cancel an email invitation sent from this task */}
      <Dialog open={Boolean(cancelInvitation)} onOpenChange={(open) => !open && setCancelInvitation(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Cancel Invitation
            </DialogTitle>
            <DialogDescription>
              Cancel the invitation to <strong>{cancelInvitation?.email}</strong>? The link in their email
              will stop working.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setCancelInvitation(null)} disabled={submittingRevoke}>
              Keep
            </Button>
            <Button variant="destructive" size="sm" onClick={handleConfirmCancelInvitation} disabled={submittingRevoke}>
              {submittingRevoke ? "Cancelling..." : "Cancel Invitation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
