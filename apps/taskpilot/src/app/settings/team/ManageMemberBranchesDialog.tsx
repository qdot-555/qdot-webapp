"use client";

import { useState, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Building2,
  X,
  Star,
  Shield,
  User,
  Check,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { FormError } from "@/components/ui/form-error";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { fadeInScale, staggerContainer, staggerItem } from "@/lib/animations";
import { TeamDialogBody, TeamDialogFooter, TeamDialogHeader, teamDialogContentClass } from "./team-ui";
import { useBranches, type Branch } from "@/lib/hooks/useBranches";
import {
  useMemberBranches,
  useUpdateMemberBranches,
  type MemberBranchAssignment,
} from "@/lib/hooks/useMemberBranches";

// ============================================================================
// Types
// ============================================================================

interface Member {
  id: string;
  userId: string;
  email: string;
  displayName?: string;
  role: string;
}

interface LocalBranchAssignment {
  branchId: string;
  branchName: string;
  branchType: string;
  role: "branch_admin" | "branch_member";
  isPrimary: boolean;
}

function mapToLocalRows(rows: MemberBranchAssignment[]): LocalBranchAssignment[] {
  return rows.map((b) => ({
    branchId: b.branchId,
    branchName: b.branchName,
    branchType: b.branchType,
    role: b.role,
    isPrimary: b.isPrimary,
  }));
}

interface ManageMemberBranchesDialogProps {
  orgId: string;
  member: Member | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// ============================================================================
// Helper Functions
// ============================================================================

function getInitials(name: string, email: string): string {
  if (name) {
    return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
  }
  return email.slice(0, 2).toUpperCase();
}

// ============================================================================
// Main Component
// ============================================================================

export default function ManageMemberBranchesDialog({
  orgId,
  member,
  open,
  onOpenChange,
}: ManageMemberBranchesDialogProps) {
  const [dirty, setDirty] = useState(false);
  const [draft, setDraft] = useState<LocalBranchAssignment[]>([]);
  const [hasChanges, setHasChanges] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Fetch data (only while dialog is open — avoids stale sync effects)
  const { data: branchesData, isLoading: branchesLoading } = useBranches(orgId);
  const { data: memberBranchesData, isLoading: memberBranchesLoading } = useMemberBranches(
    orgId,
    member?.id,
    { enabled: open }
  );
  const updateBranches = useUpdateMemberBranches(orgId, member?.id || "");

  const availableBranches = branchesData?.branches || [];

  const serverList = useMemo(
    () => mapToLocalRows(memberBranchesData?.branches ?? []),
    [memberBranchesData]
  );

  const localAssignments = dirty ? draft : serverList;

  const handleDialogOpenChange = useCallback(
    (next: boolean) => {
      if (!next) {
        setHasChanges(false);
        setApiError(null);
        setDirty(false);
        setDraft([]);
      } else {
        setHasChanges(false);
        setApiError(null);
        setDirty(false);
        setDraft([]);
      }
      onOpenChange(next);
    },
    [onOpenChange]
  );

  const patchAssignments = useCallback(
    (updater: (prev: LocalBranchAssignment[]) => LocalBranchAssignment[]) => {
      setDirty(true);
      setDraft((prev) => {
        const base = prev.length > 0 ? prev : serverList;
        return updater(base);
      });
      setHasChanges(true);
    },
    [serverList]
  );

  const handleBranchToggle = (branch: Branch) => {
    patchAssignments((prev) => {
      const existing = prev.find((a) => a.branchId === branch.id);
      if (existing) {
        const filtered = prev.filter((a) => a.branchId !== branch.id);
        if (existing.isPrimary && filtered.length > 0) {
          filtered[0].isPrimary = true;
        }
        return filtered;
      }
      return [
        ...prev,
        {
          branchId: branch.id,
          branchName: branch.name,
          branchType: branch.type,
          role: "branch_member" as const,
          isPrimary: prev.length === 0,
        },
      ];
    });
  };

  const handleRoleChange = (branchId: string, role: "branch_admin" | "branch_member") => {
    patchAssignments((prev) => prev.map((a) => (a.branchId === branchId ? { ...a, role } : a)));
  };

  const handlePrimaryChange = (branchId: string) => {
    patchAssignments((prev) =>
      prev.map((a) => ({ ...a, isPrimary: a.branchId === branchId }))
    );
  };

  const handleRemove = (branchId: string) => {
    patchAssignments((prev) => {
      const assignment = prev.find((a) => a.branchId === branchId);
      const filtered = prev.filter((a) => a.branchId !== branchId);
      if (assignment?.isPrimary && filtered.length > 0) {
        filtered[0].isPrimary = true;
      }
      return filtered;
    });
  };

  const handleSave = async () => {
    if (!member) return;
    // Clear previous error
    setApiError(null);

    try {
      await updateBranches.mutateAsync(
        localAssignments.map((a) => ({
          branchId: a.branchId,
          role: a.role,
          isPrimary: a.isPrimary,
        }))
      );
      handleDialogOpenChange(false);
    } catch (err) {
      // Show error inline in the dialog
      const errorMessage = err instanceof Error ? err.message : "Failed to update branch assignments";
      setApiError(errorMessage);
    }
  };

  const isLoading = branchesLoading || memberBranchesLoading;
  const assignedBranchIds = new Set(localAssignments.map((a) => a.branchId));
  const unassignedBranches = availableBranches.filter((b) => !assignedBranchIds.has(b.id));

  if (!member) return null;

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className={cn(teamDialogContentClass, "sm:max-w-xl")}>
        <TeamDialogHeader
          icon={Building2}
          title="Manage branch assignments"
          description={
            <>
              Assign branches to{" "}
              <span className="font-medium text-foreground">
                {member.displayName || member.email}
              </span>
              .
            </>
          }
        />

        <TeamDialogBody className="space-y-4 py-4">
        {/* Member Info */}
        <div className="flex items-center gap-3 rounded-lg bg-muted/50 p-3">
          <Avatar className="h-10 w-10">
            <AvatarFallback className="text-sm font-medium bg-primary/10 text-primary">
              {getInitials(member.displayName || "", member.email)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="font-medium truncate">
              {member.displayName || member.email.split("@")[0]}
            </p>
            <p className="text-sm text-muted-foreground truncate">{member.email}</p>
          </div>
        </div>

        {/* API Error Display */}
        <FormError message={apiError} />

        {isLoading ? (
          <LoadingOverlay message="Loading branch assignments..." size="md" />
        ) : (
          <div className="space-y-4">
            {/* Current Assignments */}
            {localAssignments.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-sm font-medium">Assigned Branches</h4>
                <motion.div
                  variants={staggerContainer}
                  initial="hidden"
                  animate="visible"
                  className="space-y-2"
                >
                  <AnimatePresence>
                    {localAssignments.map((assignment) => (
                      <motion.div
                        key={assignment.branchId}
                        variants={staggerItem}
                        initial="hidden"
                        animate="visible"
                        exit={{ opacity: 0, x: -20 }}
                        className="flex items-center justify-between gap-2 p-3 rounded-lg border bg-card"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span className="font-medium truncate">{assignment.branchName}</span>
                          <Badge variant="outline" className="text-xs shrink-0">
                            {assignment.branchType}
                          </Badge>
                          {assignment.isPrimary && (
                            <Badge variant="default" className="text-xs gap-1 shrink-0">
                              <Star className="h-3 w-3" />
                              Primary
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Select
                            value={assignment.role}
                            onValueChange={(v) =>
                              handleRoleChange(assignment.branchId, v as "branch_admin" | "branch_member")
                            }
                          >
                            <SelectTrigger className="h-8 w-28 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="branch_member">
                                <div className="flex items-center gap-1">
                                  <User className="h-3 w-3" />
                                  Member
                                </div>
                              </SelectItem>
                              <SelectItem value="branch_admin">
                                <div className="flex items-center gap-1">
                                  <Shield className="h-3 w-3" />
                                  Admin
                                </div>
                              </SelectItem>
                            </SelectContent>
                          </Select>
                          {!assignment.isPrimary && localAssignments.length > 1 && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2"
                              onClick={() => handlePrimaryChange(assignment.branchId)}
                            >
                              <Star className="h-3 w-3" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => handleRemove(assignment.branchId)}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </motion.div>
              </div>
            )}

            {localAssignments.length > 0 && unassignedBranches.length > 0 && <Separator />}

            {/* Available Branches */}
            {unassignedBranches.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-sm font-medium">Available Branches</h4>
                <ScrollArea className="h-40">
                  <div className="space-y-1">
                    {unassignedBranches.map((branch) => (
                      <div
                        key={branch.id}
                        className="flex items-center gap-2 p-2 rounded-md hover:bg-muted cursor-pointer"
                        onClick={() => handleBranchToggle(branch)}
                      >
                        <Checkbox
                          checked={assignedBranchIds.has(branch.id)}
                          onCheckedChange={() => handleBranchToggle(branch)}
                        />
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm">{branch.name}</span>
                        <Badge variant="outline" className="text-xs ml-auto">
                          {branch.type}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            )}

            {localAssignments.length === 0 && unassignedBranches.length === 0 && (
              <div className="text-center py-6 text-muted-foreground">
                No branches available. Create branches first.
              </div>
            )}
          </div>
        )}
        </TeamDialogBody>

        <TeamDialogFooter>
          <Button variant="outline" onClick={() => handleDialogOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            loading={updateBranches.isPending}
            loadingText="Saving..."
            disabled={!hasChanges || updateBranches.isPending}
          >
            <Check className="mr-2 h-4 w-4" />
            Save changes
          </Button>
        </TeamDialogFooter>
      </DialogContent>
    </Dialog>
  );
}

