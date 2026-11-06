"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Users,
  Trash2,
  Mail,
  ClipboardList,
  ShieldCheck,
  AlertCircle,
  UserPlus,
  X,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { canManageCollaborators, OrgMembershipRole } from "@/lib/auth/roles";

// ============================================================================
// Types
// ============================================================================

interface CollaboratorTask {
  taskId: string;
  taskTitle: string;
}

interface Collaborator {
  userId: string;
  membershipId: string | null;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  phoneNumber?: string | null;
  isPending?: boolean;
  tasks?: CollaboratorTask[];
  assignedTasks?: CollaboratorTask[];
}

interface OrgTask {
  id: string;
  title: string;
  priority: string;
  completedAt: string | null;
  boardName: string;
  columnName: string;
  currentCollaborator: {
    userId: string;
    displayName: string;
  } | null;
}

interface CollaboratorsTabProps {
  orgId: string;
  /** Role of the current logged-in user, to gate edit access */
  currentUserRole?: string | null;
}

// ============================================================================
// Fetchers
// ============================================================================

async function fetchCollaborators(orgId: string): Promise<Collaborator[]> {
  const res = await fetch(`/api/organizations/${orgId}/collaborators`);
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load collaborators");
  return data.collaborators ?? [];
}

async function fetchOrgTasks(orgId: string): Promise<OrgTask[]> {
  const res = await fetch(`/api/organizations/${orgId}/tasks`);
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load tasks");
  return data.tasks ?? [];
}

// ============================================================================
// Invite Collaborator Dialog
// ============================================================================

function InviteDialog({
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
  const [displayName, setDisplayName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      toast.error("Please enter a valid email address");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/organizations/${orgId}/collaborators`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleanEmail,
          displayName: displayName.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to invite collaborator");
      toast.success(
        data.invited
          ? `Invitation sent to ${cleanEmail}. They can accept via the link.`
          : `${cleanEmail} added as a collaborator.`
      );
      setEmail("");
      setDisplayName("");
      onOpenChange(false);
      onSuccess();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to invite collaborator");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[440px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <ShieldCheck className="h-5 w-5 text-muted-foreground" />
              Invite Collaborator
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground pt-1">
              Collaborators have access only to tasks they are assigned to. Sensitive customer
              data remains private. You can assign them to tasks from within this screen.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="invite-collab-email" className="text-xs font-medium">
                Email Address <span className="text-destructive">*</span>
              </Label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="invite-collab-email"
                  type="email"
                  placeholder="collaborator@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9 text-sm"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-collab-name" className="text-xs font-medium">
                Name / Agency <span className="text-muted-foreground">(Optional)</span>
              </Label>
              <div className="relative">
                <Users className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="invite-collab-name"
                  type="text"
                  placeholder="e.g. Acme Studio / John Doe"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="pl-9 text-sm"
                />
              </div>
              <p className="text-[10px] text-muted-foreground">
                Shown as their display name within the tasks they&apos;re assigned to.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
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
            >
              {submitting ? (
                <>
                  <LoadingSpinner size="sm" className="mr-2" />
                  Sending…
                </>
              ) : (
                <>
                  <UserPlus className="mr-2 h-4 w-4" />
                  Send Invite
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
// Manage Task Assignments Dialog (Multi-Select Modal)
// ============================================================================

function ManageTaskDialog({
  collaborator,
  open,
  onOpenChange,
  orgId,
  onSuccess,
  canEdit,
}: {
  collaborator: Collaborator | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orgId: string;
  onSuccess: () => void;
  canEdit: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");

  const initialTaskIds = (collaborator?.tasks ?? collaborator?.assignedTasks ?? []).map((t) => t.taskId);

  // Sync selected tasks when dialog opens or collaborator changes
  const [syncedFor, setSyncedFor] = useState<{ open: boolean; collaborator: Collaborator | null } | null>(null);
  if (!syncedFor || syncedFor.open !== open || syncedFor.collaborator !== collaborator) {
    setSyncedFor({ open, collaborator });
    if (open && collaborator) {
      const currentTasks = collaborator.tasks ?? collaborator.assignedTasks ?? [];
      setSelectedTaskIds(currentTasks.map((t) => t.taskId));
      setSearchQuery("");
    }
  }

  const { data: orgTasks = [], isLoading: loadingTasks } = useQuery({
    queryKey: ["org-tasks", orgId],
    queryFn: () => fetchOrgTasks(orgId),
    enabled: open && Boolean(orgId),
    staleTime: 5_000,
  });

  if (!collaborator) return null;

  const initials = (collaborator.displayName || "C")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const filteredTasks = orgTasks.filter((t) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      t.title.toLowerCase().includes(q) ||
      t.boardName.toLowerCase().includes(q) ||
      t.columnName.toLowerCase().includes(q)
    );
  });

  // Check if selection changed
  const isChanged =
    selectedTaskIds.length !== initialTaskIds.length ||
    selectedTaskIds.some((id) => !initialTaskIds.includes(id));

  const toggleTask = (taskId: string) => {
    if (!canEdit || saving) return;
    setSelectedTaskIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  };

  const handleClearAll = () => {
    if (!canEdit || saving) return;
    setSelectedTaskIds([]);
  };

  const handleSave = async () => {
    if (!canEdit || saving || !isChanged) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/organizations/${orgId}/collaborators/${collaborator.userId}/assign-task`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taskIds: selectedTaskIds }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update task assignments");
      toast.success(
        selectedTaskIds.length > 0
          ? `Collaborator assigned to ${selectedTaskIds.length} task${
              selectedTaskIds.length !== 1 ? "s" : ""
            }`
          : "Collaborator unassigned from all tasks"
      );
      onSuccess();
      onOpenChange(false);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to update task assignments");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px] max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border/60">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <ClipboardList className="h-5 w-5 text-muted-foreground" />
            Assign Tasks to Collaborator
          </DialogTitle>
          <DialogDescription className="text-xs">
            Select one or more tasks to allocate to this collaborator.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Collaborator Profile Banner */}
          <div className="flex items-center gap-3.5 p-3 rounded-xl border border-border/70 bg-muted/30">
            <Avatar className="h-11 w-11 shrink-0">
              {collaborator.avatarUrl ? (
                <AvatarImage src={collaborator.avatarUrl} alt={collaborator.displayName} />
              ) : null}
              <AvatarFallback className="bg-muted text-muted-foreground text-sm font-semibold">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm truncate">{collaborator.displayName}</span>
                {collaborator.isPending ? (
                  <Badge
                    variant="outline"
                    className="text-[10px] px-1.5 py-0 text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10 font-normal"
                  >
                    Pending
                  </Badge>
                ) : (
                  <Badge
                    variant="secondary"
                    className="text-[10px] px-1.5 py-0"
                  >
                    <ShieldCheck className="mr-1 h-3 w-3" />
                    Collaborator
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground truncate mt-0.5">{collaborator.email}</p>
            </div>
          </div>

          {/* Currently Assigned Summary */}
          {selectedTaskIds.length > 0 ? (
            <div className="rounded-lg border border-border/70 bg-muted/30 p-3 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                  Currently Assigned ({selectedTaskIds.length})
                </p>
                <p className="text-xs text-foreground mt-0.5 font-medium">
                  {selectedTaskIds.length} task{selectedTaskIds.length !== 1 ? "s" : ""} selected
                </p>
              </div>
              {canEdit ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={handleClearAll}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive shrink-0"
                >
                  <X className="h-3.5 w-3.5 mr-1" />
                  Clear all
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border/70 bg-muted/20 p-3 text-center">
              <p className="text-xs text-muted-foreground">
                Currently not assigned to any task. Check tasks below to assign.
              </p>
            </div>
          )}

          {/* Task Selection Section */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-foreground">
                Select Tasks from Organization
              </Label>
              <span className="text-[11px] text-muted-foreground">
                {filteredTasks.length} task{filteredTasks.length !== 1 ? "s" : ""}
              </span>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search tasks by title or board..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 text-xs h-9"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            {/* Task list with checkboxes */}
            <div className="border border-border/70 rounded-xl overflow-hidden max-h-60 overflow-y-auto divide-y divide-border/50 bg-card">
              {loadingTasks ? (
                <div className="p-4 space-y-2.5">
                  <Skeleton className="h-12 w-full rounded-lg" />
                  <Skeleton className="h-12 w-full rounded-lg" />
                  <Skeleton className="h-12 w-full rounded-lg" />
                </div>
              ) : filteredTasks.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  {searchQuery ? "No tasks match your search." : "No tasks found in this organization."}
                </div>
              ) : (
                filteredTasks.map((t) => {
                  const isSelected = selectedTaskIds.includes(t.id);
                  const isOccupiedByOther =
                    t.currentCollaborator && t.currentCollaborator.userId !== collaborator.userId;

                  return (
                    <div
                      key={t.id}
                      onClick={() => toggleTask(t.id)}
                      className={`p-3 transition-colors cursor-pointer flex items-start gap-3 ${
                        isSelected
                          ? "bg-accent/40 border-l-2 border-l-primary"
                          : "hover:bg-muted/40"
                      } ${!canEdit ? "cursor-not-allowed opacity-75" : ""}`}
                    >
                      <div className="mt-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleTask(t.id)}
                          disabled={!canEdit || saving}
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`text-xs font-medium truncate ${
                              isSelected ? "text-foreground font-semibold" : "text-foreground"
                            }`}
                          >
                            {t.title}
                          </p>
                          {t.priority ? (
                            <Badge
                              variant="outline"
                              className={`text-[9px] px-1.5 py-0 capitalize shrink-0 ${
                                t.priority === "urgent"
                                  ? "text-red-600 border-red-500/30 bg-red-500/10"
                                  : t.priority === "high"
                                  ? "text-orange-600 border-orange-500/30 bg-orange-500/10"
                                  : t.priority === "medium"
                                  ? "text-blue-600 border-blue-500/30 bg-blue-500/10"
                                  : "text-slate-600 border-slate-500/30 bg-slate-500/10"
                              }`}
                            >
                              {t.priority}
                            </Badge>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="truncate">
                            {t.boardName} &bull; {t.columnName}
                          </span>
                          {isOccupiedByOther ? (
                            <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border/60">
                              Replaces {t.currentCollaborator?.displayName}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <DialogFooter className="px-6 py-4 border-t border-border/60 bg-muted/20 gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          {canEdit ? (
            <Button
              type="button"
              disabled={saving || !isChanged}
              onClick={handleSave}
            >
              {saving ? (
                <>
                  <LoadingSpinner size="sm" className="mr-2" />
                  Saving…
                </>
              ) : (
                `Save Assignments (${selectedTaskIds.length})`
              )}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// CollaboratorRow
// ============================================================================

function CollaboratorRow({
  collaborator,
  onManageTasks,
  onRemove,
}: {
  collaborator: Collaborator;
  onManageTasks: (c: Collaborator) => void;
  onRemove: (c: Collaborator) => void;
}) {
  const initials = (collaborator.displayName || "C")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const tasks = collaborator.tasks ?? collaborator.assignedTasks ?? [];
  const taskCount = tasks.length;

  return (
    <motion.div
      variants={staggerItem}
      className="flex items-start gap-4 rounded-xl border border-border/60 bg-card p-4 transition-colors hover:bg-muted/30"
    >
      <Avatar className="h-10 w-10 shrink-0">
        {collaborator.avatarUrl ? (
          <AvatarImage src={collaborator.avatarUrl} alt={collaborator.displayName} />
        ) : null}
        <AvatarFallback className="bg-muted text-muted-foreground text-sm font-semibold">
          {initials}
        </AvatarFallback>
      </Avatar>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-sm truncate">{collaborator.displayName}</span>
          {collaborator.isPending ? (
            <Badge
              variant="outline"
              className="text-[10px] px-1.5 py-0 text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10 font-normal"
            >
              Pending
            </Badge>
          ) : (
            <Badge
              variant="secondary"
              className="text-[10px] px-1.5 py-0"
            >
              <ShieldCheck className="mr-1 h-3 w-3" />
              Collaborator
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Mail className="h-3 w-3 shrink-0" />
          <span className="truncate">{collaborator.email}</span>
        </div>

        {taskCount === 0 ? (
          <p className="text-xs text-muted-foreground italic">Not assigned to any task</p>
        ) : taskCount === 1 ? (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ClipboardList className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">
              Assigned:{" "}
              <span className="font-medium text-foreground">
                {tasks[0].taskTitle}
              </span>
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ClipboardList className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">
              Assigned to{" "}
              <span className="font-medium text-foreground">{taskCount} tasks</span>
              <span className="text-muted-foreground ml-1">
                ({tasks.slice(0, 2).map((t) => t.taskTitle).join(", ")}
                {taskCount > 2 ? `, +${taskCount - 2} more` : ""}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs gap-1.5 text-foreground"
          onClick={() => onManageTasks(collaborator)}
          title="Assign or change tasks"
        >
          <ClipboardList className="h-3.5 w-3.5 text-muted-foreground" />
          <span>{taskCount > 0 ? "Manage Tasks" : "Assign Tasks"}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
          onClick={() => onRemove(collaborator)}
          title="Remove collaborator"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span className="sr-only">Remove {collaborator.displayName}</span>
        </Button>
      </div>
    </motion.div>
  );
}

// ============================================================================
// CollaboratorsTab
// ============================================================================

export default function CollaboratorsTab({ orgId, currentUserRole }: CollaboratorsTabProps) {
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState(false);
  const [toRemove, setToRemove] = useState<Collaborator | null>(null);
  const [replacementUserId, setReplacementUserId] = useState<string>("none");
  const [toManageTask, setToManageTask] = useState<Collaborator | null>(null);
  const [showInvite, setShowInvite] = useState(false);

  // Only owner/admin/member with manage-collaborator rights can invite or edit
  const canEdit = currentUserRole
    ? canManageCollaborators(currentUserRole as OrgMembershipRole)
    : true;

  const { data: collaborators, isLoading, error } = useQuery({
    queryKey: ["collaborators", orgId],
    queryFn: () => fetchCollaborators(orgId),
    enabled: Boolean(orgId),
  });

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["collaborators", orgId] }),
      queryClient.invalidateQueries({ queryKey: ["org-tasks", orgId] }),
      queryClient.invalidateQueries({ queryKey: ["organization-members"] }),
      queryClient.invalidateQueries({ queryKey: ["organizations"] }),
    ]);
  };

  const handleRemoveConfirm = async () => {
    if (!toRemove) return;
    setRemoving(true);
    try {
      const assignedTasks = toRemove.tasks ?? toRemove.assignedTasks ?? [];
      const assignedTaskIds = assignedTasks.map((t) => t.taskId);

      // 1. If user selected a replacement collaborator, transfer the assigned tasks
      if (replacementUserId && replacementUserId !== "none" && assignedTaskIds.length > 0) {
        const replacementCollab = collaborators?.find((c) => c.userId === replacementUserId);
        const replacementExisting = (
          replacementCollab?.tasks ?? replacementCollab?.assignedTasks ?? []
        ).map((t) => t.taskId);
        const mergedTaskIds = [...new Set([...replacementExisting, ...assignedTaskIds])];

        const reassignRes = await fetch(
          `/api/organizations/${orgId}/collaborators/${replacementUserId}/assign-task`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ taskIds: mergedTaskIds }),
          }
        );
        const reassignData = await reassignRes.json().catch(() => ({}));
        if (!reassignRes.ok || !reassignData.ok) {
          throw new Error(reassignData.error || "Failed to reassign tasks to the replacement collaborator");
        }
      }

      // 2. Remove / revoke the collaborator
      if (toRemove.isPending) {
        // Pending invitation: revoke directly
        const res = await fetch(
          `/api/organizations/${orgId}/invitations/${toRemove.userId}`,
          { method: "DELETE" }
        );
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Failed to cancel invitation");
      } else {
        // Active collaborator: call unified deletion endpoint
        const res = await fetch(
          `/api/organizations/${orgId}/collaborators/${toRemove.userId}`,
          { method: "DELETE" }
        );
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Failed to remove collaborator");
      }

      if (replacementUserId && replacementUserId !== "none" && assignedTaskIds.length > 0) {
        const replacementName =
          collaborators?.find((c) => c.userId === replacementUserId)?.displayName || "collaborator";
        toast.success(
          `${toRemove.displayName} removed. ${assignedTaskIds.length} task${
            assignedTaskIds.length !== 1 ? "s" : ""
          } reassigned to ${replacementName}.`
        );
      } else {
        toast.success(`${toRemove.displayName} has been removed`);
      }

      await invalidate();
      setToRemove(null);
      setReplacementUserId("none");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to remove collaborator");
    } finally {
      setRemoving(false);
    }
  };

  const removeAssignedTasks = toRemove
    ? toRemove.tasks ?? toRemove.assignedTasks ?? []
    : [];
  const otherCollaborators = (collaborators ?? []).filter(
    (c) => c.userId !== toRemove?.userId
  );

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-4 rounded-xl border border-border/60 p-4">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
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
        <p className="text-sm">Failed to load collaborators. Please refresh and try again.</p>
      </div>
    );
  }

  return (
    <>
      {/* Header row */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="text-sm text-muted-foreground">
            {collaborators && collaborators.length > 0
              ? `${collaborators.length} collaborator${collaborators.length !== 1 ? "s" : ""}`
              : "No collaborators yet"}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => setShowInvite(true)}
          className="gap-2"
        >
          <UserPlus className="h-4 w-4" />
          Invite Collaborator
        </Button>
      </div>

      {/* List */}
      {!collaborators || collaborators.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-6 py-12 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <Users className="h-6 w-6 text-muted-foreground" />
          </div>
          <h3 className="text-base font-semibold mb-1">No collaborators yet</h3>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-4">
            Invite a collaborator by email. They will have access only to tasks you assign
            them to, and all sensitive customer data stays private.
          </p>
          <Button
            type="button"
            size="sm"
            onClick={() => setShowInvite(true)}
            className="gap-2"
          >
            <UserPlus className="h-4 w-4" />
            Invite Collaborator
          </Button>
        </div>
      ) : (
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="space-y-3"
        >
          {collaborators.map((c) => (
            <CollaboratorRow
              key={c.userId}
              collaborator={c}
              onManageTasks={setToManageTask}
              onRemove={(collab) => {
                setReplacementUserId("none");
                setToRemove(collab);
              }}
            />
          ))}
        </motion.div>
      )}

      {/* Invite Dialog */}
      <InviteDialog
        open={showInvite}
        onOpenChange={setShowInvite}
        orgId={orgId}
        onSuccess={invalidate}
      />

      {/* Task Assignment Popup Dialog */}
      <ManageTaskDialog
        collaborator={toManageTask}
        open={!!toManageTask}
        onOpenChange={(open) => !open && setToManageTask(null)}
        orgId={orgId}
        canEdit={canEdit}
        onSuccess={async () => {
          await invalidate();
          setToManageTask(null);
        }}
      />

      {/* Remove Confirmation Dialog with optional task reassignment */}
      <Dialog
        open={!!toRemove}
        onOpenChange={(open) => {
          if (!open) {
            setToRemove(null);
            setReplacementUserId("none");
          }
        }}
      >
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-destructive" />
              Remove Collaborator
            </DialogTitle>
            <DialogDescription className="pt-1">
              Are you sure you want to remove{" "}
              <span className="font-semibold text-foreground">{toRemove?.displayName}</span>{" "}
              as a collaborator?
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {removeAssignedTasks.length > 0 ? (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-2 text-xs">
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>
                    Currently assigned to {removeAssignedTasks.length} task{removeAssignedTasks.length !== 1 ? "s" : ""}:
                  </span>
                </div>
                <ul className="pl-6 list-disc space-y-0.5 text-muted-foreground">
                  {removeAssignedTasks.slice(0, 3).map((t) => (
                    <li key={t.taskId} className="truncate font-medium text-foreground">
                      {t.taskTitle}
                    </li>
                  ))}
                  {removeAssignedTasks.length > 3 ? (
                    <li className="italic text-muted-foreground">
                      +{removeAssignedTasks.length - 3} more task{removeAssignedTasks.length - 3 !== 1 ? "s" : ""}
                    </li>
                  ) : null}
                </ul>
              </div>
            ) : null}

            {/* Optional Reassign Selector */}
            {removeAssignedTasks.length > 0 ? (
              <div className="space-y-2 pt-1">
                <Label htmlFor="reassign-collaborator-select" className="text-xs font-semibold text-foreground">
                  Reassign tasks to another collaborator (Optional)
                </Label>
                <Select
                  value={replacementUserId}
                  onValueChange={setReplacementUserId}
                  disabled={removing}
                >
                  <SelectTrigger id="reassign-collaborator-select" className="text-xs h-9">
                    <SelectValue placeholder="Select a collaborator" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs">
                      None (Unassign tasks)
                    </SelectItem>
                    {otherCollaborators.map((c) => (
                      <SelectItem key={c.userId} value={c.userId} className="text-xs">
                        {c.displayName} {c.isPending ? "(Pending)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  {replacementUserId !== "none"
                    ? `Tasks will be transferred to ${
                        otherCollaborators.find((c) => c.userId === replacementUserId)?.displayName || "the selected collaborator"
                      } upon removal.`
                    : "Tasks will become unassigned from this collaborator."}
                </p>
              </div>
            ) : null}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              disabled={removing}
              onClick={() => {
                setToRemove(null);
                setReplacementUserId("none");
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={removing}
              onClick={handleRemoveConfirm}
            >
              {removing ? (
                <>
                  <LoadingSpinner size="sm" className="mr-2" />
                  Removing…
                </>
              ) : replacementUserId !== "none" && removeAssignedTasks.length > 0 ? (
                "Reassign & Remove"
              ) : (
                "Remove collaborator"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
