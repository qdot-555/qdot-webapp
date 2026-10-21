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
  const [selectedTargetOrgId, setSelectedTargetOrgId] = useState<string>("");
  const [inviteEmail, setInviteEmail] = useState<string>("");
  const [inviteMode, setInviteMode] = useState<"existing" | "email">("existing");
  const [submittingDelegate, setSubmittingDelegate] = useState(false);

  // Revoke Dialog State
  const [revokeTarget, setRevokeTarget] = useState<TaskDelegationDTO | null>(null);
  const [submittingRevoke, setSubmittingRevoke] = useState(false);
  const [cancelInvitation, setCancelInvitation] = useState<PendingTaskInvitation | null>(null);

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
      });
      if (candidateOrgs.length === 0) {
        setInviteMode("email");
      }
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
      toast.success("Delegation accepted");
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
      toast.success("Delegation declined");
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

  // Action: Create new child delegation or invite by email
  const handleCreateDelegation = async () => {
    if (inviteMode === "existing" && meta?.candidateOrgs && meta.candidateOrgs.length > 0) {
      if (!selectedTargetOrgId) {
        toast.error("Please select a partner organization");
        return;
      }
      try {
        setSubmittingDelegate(true);
        const res = await fetch(`/api/tasks/${taskId}/delegations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            targetOrgId: selectedTargetOrgId,
            parentDelegationId: incomingDelegation?.id ?? null,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Failed to delegate task");
        toast.success("Delegation sent. It becomes active when the partner organization accepts it.");
        setDelegateDialogOpen(false);
        setSelectedTargetOrgId("");
        await loadDelegations();
        onDelegationChange?.();
      } catch (err: any) {
        toast.error(err.message || "Failed to delegate task");
      } finally {
        setSubmittingDelegate(false);
      }
    } else {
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
        // Step 1: Send invitation / link organization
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

        // Step 2: If target organization was resolved, delegate task directly
        if (linkData.targetOrg?.id) {
          const delegRes = await fetch(`/api/tasks/${taskId}/delegations`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              targetOrgId: linkData.targetOrg.id,
              parentDelegationId: incomingDelegation?.id ?? null,
            }),
          });
          const delegData = await delegRes.json();
          if (delegRes.ok && delegData.ok) {
            toast.success(`Invitation sent to ${linkData.targetOrg.name || cleanEmail}. The task becomes active when they accept.`);
          } else {
            throw new Error(delegData.error || "Could not delegate the task to this organization");
          }
        } else if (linkData.isEmailInvitation) {
          toast.success(
            linkData.taskRecorded
              ? `Invitation sent to ${cleanEmail}. The task is shared once they join and accept.`
              : `Collaboration invitation sent to ${cleanEmail}`
          );
        } else {
          toast.success(linkData.message || `Collaboration invitation sent to ${cleanEmail}`);
        }

        setDelegateDialogOpen(false);
        setInviteEmail("");
        setSelectedTargetOrgId("");
        await loadDelegations();
        onDelegationChange?.();
      } catch (err: any) {
        toast.error(err.message || "Failed to invite collaborator");
      } finally {
        setSubmittingDelegate(false);
      }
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

  const hasCandidateOrgs = Boolean(meta?.candidateOrgs && meta.candidateOrgs.length > 0);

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
            Delegated by:{" "}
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
                onClick={() => handleDecline(incomingDelegation.id)}
              >
                <X className="h-3 w-3" />
                Decline
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Collaborators List & Action */}
      <div className="space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Collaborators</span>
        <div className="flex flex-wrap items-center gap-2">
          {activeOutgoing.map((d) => (
            <Badge
              key={d.id}
              variant="secondary"
              className="h-8 gap-1.5 pl-2.5 pr-1.5 text-xs font-medium bg-muted/60 hover:bg-muted border border-border/70"
            >
              <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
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
                  onClick={() => setRevokeTarget(d)}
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
              <span>{d.delegatedToOrgName || "Partner"}</span>
              <span className="inline-flex items-center gap-1 rounded-sm bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                <Clock className="h-3 w-3" />
                Invitation pending
              </span>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setRevokeTarget(d)}
                  className="ml-1 rounded-sm p-0.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                  aria-label={`Cancel invitation to ${d.delegatedToOrgName || "partner organization"}`}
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
              onClick={() => {
                setInviteMode(hasCandidateOrgs ? "existing" : "email");
                setDelegateDialogOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Delegate to another organization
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

      {/* DIALOG 1: Add Collaborator Dialog */}
      <Dialog open={delegateDialogOpen} onOpenChange={setDelegateDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Collaborator</DialogTitle>
            <DialogDescription>
              {hasCandidateOrgs
                ? "Select a connected partner organization or invite a new collaborator by email."
                : "Invite a collaborator organization to work on this task by entering their email address."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {hasCandidateOrgs && (
              <div className="flex items-center gap-2 border-b border-border/60 pb-3">
                <Button
                  type="button"
                  variant={inviteMode === "existing" ? "default" : "outline"}
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setInviteMode("existing")}
                >
                  Connected Partners
                </Button>
                <Button
                  type="button"
                  variant={inviteMode === "email" ? "default" : "outline"}
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setInviteMode("email")}
                >
                  Invite by Email
                </Button>
              </div>
            )}

            {inviteMode === "existing" && hasCandidateOrgs ? (
              <div className="space-y-1.5">
                <label htmlFor="partner-org-select" className="text-xs font-medium">
                  Collaborator Organization
                </label>
                <select
                  id="partner-org-select"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring"
                  value={selectedTargetOrgId}
                  onChange={(e) => setSelectedTargetOrgId(e.target.value)}
                >
                  <option value="">Select an organization...</option>
                  {meta?.candidateOrgs?.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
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
            )}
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
                (inviteMode === "existing" && hasCandidateOrgs ? !selectedTargetOrgId : !inviteEmail.trim())
              }
            >
              {submittingDelegate
                ? "Processing..."
                : inviteMode === "existing" && hasCandidateOrgs
                  ? "Delegate"
                  : "Send Invite & Delegate"}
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
                  <strong>{revokeTarget?.delegatedToOrgName || "this organization"}</strong>? They will no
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
