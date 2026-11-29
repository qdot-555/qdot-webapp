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
  Link2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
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
import Link from "next/link";
import { CopyValue } from "@/components/collaborators/CopyValue";
import { OrganizationSearch, type FoundOrganization } from "@/components/collaborators/OrganizationSearch";
import { useOrganizationSettingsScopeOptional } from "@/components/settings/OrganizationSettingsScope";

/** The partner's own person on a connection: who accepted our request, or who sent theirs. */
function partnerContact(link: OrgDelegationLinkDTO): UserProfileLite | null {
  return link.direction === "outgoing" ? link.approvedBy : link.requestedBy;
}

function personName(p: UserProfileLite | null | undefined): string | null {
  return p?.displayName || p?.email || null;
}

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
  /** The email this organization invited (outgoing requests only). */
  invitedEmail?: string | null;
  delegatedTasks?: Array<{ id: string; title: string; status: string }>;
}

interface PendingEmailInvitation {
  id: string;
  email: string;
  role: string;
  status: string;
  /** Accepted by someone with no organization yet: connects once they create one. */
  awaitingOrganization?: boolean;
  invitedBy?: UserProfileLite | null;
  acceptedAt?: string | null;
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
  const [mode, setMode] = useState<"org" | "email">("org");
  const [email, setEmail] = useState("");
  const [org, setOrg] = useState<FoundOrganization | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const close = () => {
    setEmail("");
    setOrg(null);
    onOpenChange(false);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (mode === "email" && !cleanEmail) {
      toast.error("Please enter a valid email address");
      return;
    }
    if (mode === "org" && !org) {
      toast.error("Choose an organization");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/organizations/${orgId}/delegation-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "email" ? { email: cleanEmail } : { targetOrgId: org!.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to send collaboration invitation");
      }
      toast.success(
        mode === "email"
          ? data.message || `Collaboration invitation sent to ${cleanEmail}`
          : data.message === "Link already exists"
            ? `You already have a connection or request with ${org!.name}`
            : `Request sent to ${org!.name}. Their owners and admins will answer it.`
      );
      close();
      onSuccess();
    } catch (err: any) {
      toast.error(err.message || "Failed to send invitation");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? onOpenChange(v) : close())}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Building2 className="h-5 w-5 text-primary" />
            Add Collaborator
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground pt-1">
            Invite another organization to collaborate on tasks. Find it by name or code, or invite a person there by
            email.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-xs font-medium" role="tablist">
          {([
            ["org", "Find organization"],
            ["email", "Invite by email"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => setMode(value)}
              className={`rounded-md px-3 py-1.5 transition-colors ${mode === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={send} className="space-y-4 py-1">
          {mode === "org" ? (
            <div className="space-y-1.5">
              <OrganizationSearch orgId={orgId} selected={org} onSelect={setOrg} autoFocus />
              <p className="text-[11px] text-muted-foreground">
                The request goes to that organization&apos;s owners and admins. Only organizations that allow it can be
                found, and you see only their name and code.
              </p>
            </div>
          ) : (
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
              />
              <p className="text-[11px] text-muted-foreground">
                If this person already works in an organization on Qdot, the request goes to that organization: its
                owners and admins answer, and this person is kept informed. If they are new, they get a link to sign up.
              </p>
            </div>
          )}

          <DialogFooter className="pt-2 gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={close} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting || (mode === "email" ? !email.trim() : !org)}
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
                  {mode === "email" ? "Send Invitation" : "Send Request"}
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

export function DelegateTaskToPartnerDialog({
  open,
  onOpenChange,
  orgId,
  partner,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orgId: string;
  partner: { id: string; name: string } | null;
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
    if (!selectedTaskId || !partner) return;
    try {
      setSubmitting(true);
      const res = await fetch(`/api/tasks/${selectedTaskId}/delegations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetOrgId: partner.id,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to delegate task");
      toast.success(`Delegation sent to ${partner.name}. It becomes active when they accept it.`);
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
            Delegate Task to {partner?.name || "Partner"}
          </DialogTitle>
          <DialogDescription>
            Select a task from your organization to collaborate on with {partner?.name}.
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
// Privacy: can other organizations find us to invite us?
// ============================================================================

function DiscoverabilitySetting({ orgId }: { orgId: string }) {
  const queryClient = useQueryClient();
  const key = ["collaboration-visibility", orgId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: async (): Promise<boolean> => {
      const res = await fetch(`/api/organizations/${orgId}/collaboration-visibility`);
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to load");
      return Boolean(json.discoverable);
    },
    enabled: Boolean(orgId),
  });
  const [saving, setSaving] = useState(false);

  const change = async (discoverable: boolean) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/organizations/${orgId}/collaboration-visibility`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ discoverable }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to save");
      queryClient.setQueryData(key, discoverable);
      toast.success(discoverable ? "Other organizations can now find you to collaborate" : "Your organization is hidden from search");
    } catch (err: any) {
      toast.error(err.message || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-border/60 bg-card p-4">
      <div className="space-y-0.5">
        <p className="text-sm font-medium">Let other organizations find us</p>
        <p className="text-xs text-muted-foreground">
          When on, owners and admins of other organizations can find yours by name or code to send a collaboration
          request. They see only your organization&apos;s name and code. When off, they can still invite someone here
          by email.
        </p>
      </div>
      <Switch
        checked={data ?? true}
        disabled={data === undefined || saving}
        onCheckedChange={(v) => void change(v)}
        aria-label="Let other organizations find us"
      />
    </div>
  );
}

// ============================================================================
// Main Collaborators Tab
// ============================================================================

export default function CollaboratorsTab({ orgId, currentUserRole }: CollaboratorsTabProps) {
  const queryClient = useQueryClient();
  const scope = useOrganizationSettingsScopeOptional();
  const detailsHref = (linkId: string) =>
    scope ? scope.hrefFor(`/settings/team/collaborators/${linkId}`) : `/settings/team/collaborators/${linkId}`;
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

      {canEdit ? <DiscoverabilitySetting orgId={orgId} /> : null}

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
                    {link.requestedBy?.email ? (
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Mail className="h-3 w-3" />
                        <CopyValue value={link.requestedBy.email} label="Email" href={`mailto:${link.requestedBy.email}`} />
                      </p>
                    ) : null}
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
                      {link.invitedEmail ? <Mail className="h-4 w-4" /> : link.partnerOrg.name.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {link.invitedEmail ? (
                        <CopyValue value={link.invitedEmail} label="Email" className="text-sm" />
                      ) : (
                        <span className="font-semibold text-sm text-foreground truncate">
                          {link.partnerOrg.name}
                        </span>
                      )}
                      <Badge variant="outline" className="text-[10px] text-muted-foreground">
                        Awaiting Acceptance
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {link.invitedEmail ? "Their organization is named once they accept · " : ""}
                      Sent by {link.requestedBy?.displayName || link.requestedBy?.email || "you"} on{" "}
                      {new Date(link.createdAt).toLocaleDateString()}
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
                    <div className="flex flex-wrap items-center gap-2">
                      <CopyValue value={inv.email} label="Email" className="text-sm" />
                      {inv.awaitingOrganization ? (
                        <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/30 bg-amber-500/10">
                          Accepted · setting up their organization
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] text-muted-foreground">
                          Email Invitation Sent
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {inv.awaitingOrganization
                        ? `Accepted${inv.acceptedAt ? ` on ${new Date(inv.acceptedAt).toLocaleDateString()}` : ""}. You are connected as soon as they create their organization.`
                        : `Sent${personName(inv.invitedBy) ? ` by ${personName(inv.invitedBy)}` : ""}${inv.createdAt ? ` on ${new Date(inv.createdAt).toLocaleDateString()}` : ""}${inv.expiresAt ? ` · expires ${new Date(inv.expiresAt).toLocaleDateString()}` : ""} · waiting for them to sign up and accept`}
                    </p>
                  </div>
                </div>
                {!inv.awaitingOrganization && inv.invitationUrl ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-xs text-muted-foreground shrink-0 gap-1.5"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(inv.invitationUrl!);
                        toast.success("Invitation link copied");
                      } catch {
                        toast.error("Could not copy the link");
                      }
                    }}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Copy invite link
                  </Button>
                ) : null}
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
              const contact = partnerContact(link);
              const ours = link.direction === "outgoing" ? link.requestedBy : link.approvedBy;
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
                          <Link
                            href={detailsHref(link.id)}
                            className="font-semibold text-sm text-foreground truncate hover:text-primary hover:underline"
                          >
                            {link.partnerOrg.name}
                          </Link>
                          <Badge
                            variant="secondary"
                            className="text-[10px] bg-emerald-500/10 text-emerald-600 border-emerald-500/20 font-medium"
                          >
                            <CheckCircle2 className="mr-1 h-3 w-3 text-emerald-600" />
                            Connected
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-y-0.5 gap-x-2 text-xs text-muted-foreground">
                          <UserCheck className="h-3 w-3 text-muted-foreground" />
                          {contact ? (
                            <>
                              <span>
                                Contact <span className="font-medium text-foreground">{personName(contact)}</span>
                              </span>
                              {contact.email && contact.email !== contact.displayName ? (
                                <CopyValue value={contact.email} label="Email" href={`mailto:${contact.email}`} />
                              ) : null}
                            </>
                          ) : (
                            <span>No contact recorded</span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-y-0.5 gap-x-2 text-[11px] text-muted-foreground">
                          {personName(ours) ? (
                            <span>
                              {link.direction === "outgoing" ? "Invited by" : "Accepted by"}{" "}
                              <span className="text-foreground">{personName(ours)}</span> (your organization)
                            </span>
                          ) : null}
                          {personName(ours) ? <span>&bull;</span> : null}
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
        partner={delegatingPartnerLink?.partnerOrg ?? null}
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
