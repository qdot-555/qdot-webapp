"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Crown,
  Shield,
  User,
  Users,
  Eye,
  MoreHorizontal,
  UserMinus,
  ChevronDown,
  Search,
  Building2,
  Star,
  Settings2,
  Filter,
  CheckSquare,
  Square,
  X,
  UserPlus,
} from "lucide-react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { staggerContainer, staggerItem } from "@/lib/animations";
import {
  useOrganizationMembers,
  useUpdateMemberRole,
  useRemoveMember,
  type MemberBranchInfo,
} from "@/lib/hooks/useWorkspaces";
import { useBranches } from "@/lib/hooks/useBranches";
import ManageMemberBranchesDialog from "./ManageMemberBranchesDialog";
import MemberFilters, { type FilterState } from "./MemberFilters";
import BulkAssignDialog from "./BulkAssignDialog";
import InviteMemberDialog from "./InviteMemberDialog";
import { getMemberInitials, getMemberLabel } from "./member-display";
import {
  TeamDialogFooter,
  TeamDialogHeader,
  TeamEmptyState,
  TeamFilterPanel,
  TeamListRow,
  TeamToolbar,
  teamDialogContentClass,
} from "./team-ui";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";

// ============================================================================
// Types & Constants
// ============================================================================

type Role = "owner" | "admin" | "member" | "viewer" | "collaborator";

interface Member {
  id: string;
  userId: string;
  email: string | null;
  displayName?: string | null;
  role: Role;
  joinedAt: string;
  branches?: MemberBranchInfo[];
}

const roleConfig: Record<Role, { label: string; icon: React.ComponentType<{ className?: string }>; color: string }> = {
  owner: { label: "Owner", icon: Crown, color: "text-amber-500" },
  admin: { label: "Admin", icon: Shield, color: "text-blue-500" },
  member: { label: "Member", icon: User, color: "text-green-500" },
  viewer: { label: "Viewer", icon: Eye, color: "text-muted-foreground" },
  collaborator: { label: "Collaborator", icon: Users, color: "text-amber-400" },
};

const defaultFilters: FilterState = {
  roles: [],
  branches: [],
  branchAssignment: "any",
};

// ============================================================================
// Sub-components
// ============================================================================

interface MemberRowProps {
  member: Member;
  currentUserRole: Role;
  onRoleChange: (memberId: string, role: Role) => void;
  onRemove: (member: Member) => void;
  onManageBranches: (member: Member) => void;
  isUpdating: boolean;
  isSelected?: boolean;
  onSelect?: (memberId: string, selected: boolean) => void;
  selectionMode?: boolean;
  highlighted?: boolean;
}

function MemberRow({
  member,
  currentUserRole,
  onRoleChange,
  onRemove,
  onManageBranches,
  isUpdating,
  isSelected = false,
  onSelect,
  selectionMode = false,
  highlighted = false,
}: MemberRowProps) {
  const [expanded, setExpanded] = useState(false);
  const config = roleConfig[member.role];
  const RoleIcon = config.icon;
  const canManage = currentUserRole === "owner" || (currentUserRole === "admin" && member.role !== "owner" && member.role !== "admin");
  const canChangeRole = currentUserRole === "owner" && member.role !== "owner";

  // Use inline branches from member data (fetched with includeBranches)
  const memberBranches = member.branches || [];

  return (
    <motion.div variants={staggerItem} id={`member-${member.id}`}>
      <TeamListRow
        className={cn(
          "overflow-hidden transition-shadow",
          isSelected && "ring-2 ring-primary",
          highlighted && "ring-2 ring-primary/70 bg-primary/5"
        )}
      >
      <div className="flex items-center justify-between gap-4 p-4 hover:bg-accent/30 transition-colors">
        <div className="flex items-center gap-3 min-w-0">
          {selectionMode && (
            <Checkbox
              checked={isSelected}
              onCheckedChange={(checked) => onSelect?.(member.id, !!checked)}
              className="shrink-0"
            />
          )}
          <Avatar className="h-10 w-10 shrink-0">
            <AvatarFallback className="text-sm font-medium bg-primary/10 text-primary">
              {getMemberInitials(member.displayName, member.email)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-medium truncate">
                {getMemberLabel(member.displayName, member.email)}
              </span>
              <Badge variant="outline" className={cn("shrink-0 gap-1", config.color)}>
                <RoleIcon className="h-3 w-3" />
                {config.label}
              </Badge>
              {memberBranches.length > 0 && (
                <Badge variant="secondary" className="shrink-0 gap-1 text-xs">
                  <Building2 className="h-3 w-3" />
                  {memberBranches.length} branch{memberBranches.length !== 1 ? "es" : ""}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground truncate">
              {member.email || "No email on file"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {memberBranches.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 px-2"
              onClick={() => setExpanded(!expanded)}
            >
              <ChevronDown className={cn("h-4 w-4 transition-transform", expanded && "rotate-180")} />
            </Button>
          )}

          {canChangeRole && (
            <Select
              value={member.role}
              onValueChange={(value) => onRoleChange(member.id, value as Role)}
              disabled={isUpdating}
            >
              <SelectTrigger className="w-[120px] h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="admin">Admin</SelectItem>
                <SelectItem value="member">Member</SelectItem>
                <SelectItem value="viewer">Viewer</SelectItem>
              </SelectContent>
            </Select>
          )}

          {canManage && member.role !== "owner" && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  aria-label={`Actions for ${getMemberLabel(member.displayName, member.email)}`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => onManageBranches(member)}>
                  <Building2 className="mr-2 h-4 w-4" />
                  Manage branches
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => onRemove(member)}
                  className="text-destructive focus:text-destructive"
                >
                  <UserMinus className="mr-2 h-4 w-4" />
                  Remove from team
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {/* Expandable Branches Section */}
      <AnimatePresence>
        {expanded && memberBranches.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="border-t bg-muted/30"
          >
            <div className="p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">Branch Assignments</span>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs"
                    onClick={() => onManageBranches(member)}
                  >
                    <Settings2 className="h-3 w-3 mr-1" />
                    Edit
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {memberBranches.map((branch: MemberBranchInfo) => (
                  <Badge
                    key={branch.branchId}
                    variant={branch.isPrimary ? "default" : "secondary"}
                    className="gap-1"
                  >
                    {branch.isPrimary && <Star className="h-3 w-3" />}
                    <Building2 className="h-3 w-3" />
                    {branch.branchName}
                    <span className="text-xs opacity-70">
                      ({branch.role === "branch_admin" ? "Admin" : "Member"})
                    </span>
                  </Badge>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </TeamListRow>
    </motion.div>
  );
}

function MembersSkeleton() {
  return (
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <div key={i} className="flex items-center justify-between gap-4 rounded-lg border p-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
          </div>
          <Skeleton className="h-8 w-24" />
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

interface MembersTabProps {
  orgId: string;
  initialBranchFilter?: { branchId: string; branchName: string } | null;
}

export default function MembersTab({ orgId, initialBranchFilter }: MembersTabProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<FilterState>(defaultFilters);
  const [memberToRemove, setMemberToRemove] = useState<Member | null>(null);
  const [memberToManageBranches, setMemberToManageBranches] = useState<Member | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBulkDialog, setShowBulkDialog] = useState(false);
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [highlightedMemberId, setHighlightedMemberId] = useState<string | null>(null);
  const highlightHandledRef = useRef<string | null>(null);

  // Fetch members with branch data for filtering
  const { data, isLoading } = useOrganizationMembers(orgId, { includeBranches: true });
  const { data: branchesData } = useBranches(orgId);
  const updateRole = useUpdateMemberRole(orgId);
  const removeMember = useRemoveMember(orgId);

  const members: Member[] = data?.members || [];
  const availableBranches = branchesData?.branches || [];
  const currentUserRole: Role = data?.currentUserRole || "member";
  const canBulkEdit = currentUserRole === "owner" || currentUserRole === "admin";

  /** Branch IDs applied when filtering (URL branch applies if user has not chosen other branches). */
  const effectiveBranchIds = useMemo(() => {
    if (filters.branches.length > 0) return filters.branches;
    if (
      initialBranchFilter &&
      availableBranches.some((b) => b.id === initialBranchFilter.branchId)
    ) {
      return [initialBranchFilter.branchId];
    }
    return filters.branches;
  }, [filters.branches, initialBranchFilter, availableBranches]);

  /** Filters as shown in the filter panel (includes URL-implied branch when applicable). */
  const filtersForUi = useMemo(
    (): FilterState => ({
      ...filters,
      branches: effectiveBranchIds,
    }),
    [filters, effectiveBranchIds]
  );

  const urlBranchFilterActive = useMemo(
    () =>
      Boolean(
        initialBranchFilter &&
          availableBranches.some((b) => b.id === initialBranchFilter.branchId)
      ),
    [initialBranchFilter, availableBranches]
  );

  const showFiltersPanel = showFilters || urlBranchFilterActive;

  // Apply filters
  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      // Text search
      if (search.trim()) {
        const query = search.toLowerCase();
        const matchesSearch =
          m.email?.toLowerCase().includes(query) ||
          m.displayName?.toLowerCase().includes(query);
        if (!matchesSearch) return false;
      }

      // Role filter
      if (filters.roles.length > 0 && !filters.roles.includes(m.role)) {
        return false;
      }

      // Branch assignment filter
      const memberBranches = m.branches || [];
      if (filters.branchAssignment === "assigned" && memberBranches.length === 0) {
        return false;
      }
      if (filters.branchAssignment === "unassigned" && memberBranches.length > 0) {
        return false;
      }

      // Specific branch filter
      if (effectiveBranchIds.length > 0) {
        const memberBranchIds = memberBranches.map((b) => b.branchId);
        const hasMatchingBranch = effectiveBranchIds.some((bid) =>
          memberBranchIds.includes(bid)
        );
        if (!hasMatchingBranch) return false;
      }

      return true;
    });
  }, [members, search, filters, effectiveBranchIds]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.roles.length > 0) count++;
    if (effectiveBranchIds.length > 0) count++;
    if (filters.branchAssignment !== "any") count++;
    return count;
  }, [filters, effectiveBranchIds]);

  // Selection handlers
  const handleSelect = useCallback((memberId: string, selected: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (selected) {
        next.add(memberId);
      } else {
        next.delete(memberId);
      }
      return next;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    if (selectedIds.size === filteredMembers.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredMembers.map((m) => m.id)));
    }
  }, [filteredMembers, selectedIds.size]);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  const handleRoleChange = async (memberId: string, role: Role) => {
    await updateRole.mutateAsync({ memberId, role });
  };

  const handleRemove = async () => {
    if (!memberToRemove) return;
    await removeMember.mutateAsync(memberToRemove.id);
    setMemberToRemove(null);
  };

  useEffect(() => {
    const highlightId = searchParams.get("highlight");
    if (!highlightId || highlightHandledRef.current === highlightId || isLoading) return;

    const member = members.find((m) => m.id === highlightId);
    if (!member) {
      if (members.length > 0) {
        highlightHandledRef.current = highlightId;
        toast.error("Team member not found in the current list");
        router.replace(pathname);
      }
      return;
    }

    highlightHandledRef.current = highlightId;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot ?highlight= deep link: gated on highlightHandledRef, then scrolls the row into view and rewrites the URL
    setHighlightedMemberId(highlightId);
    setSearch("");

    requestAnimationFrame(() => {
      document.getElementById(`member-${highlightId}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    });

    const clearHighlight = window.setTimeout(() => setHighlightedMemberId(null), 4000);
    router.replace(pathname);

    return () => window.clearTimeout(clearHighlight);
  }, [searchParams, members, isLoading, router, pathname]);

  if (isLoading) {
    return <MembersSkeleton />;
  }

  return (
    <div className="space-y-4">
      {/* Branch Filter Info Banner */}
      {initialBranchFilter &&
        urlBranchFilterActive &&
        effectiveBranchIds.includes(initialBranchFilter.branchId) && (
        <Alert className="border-primary/30 bg-primary/5">
          <Building2 className="h-4 w-4 text-primary" />
          <AlertDescription className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>
              Showing members assigned to{" "}
              <span className="font-semibold text-foreground">
                {initialBranchFilter.branchName}
              </span>
            </span>
            <Button
            variant="outline"
            size="sm"
            className="h-7 shrink-0 self-start sm:self-center"
            onClick={() => {
              setFilters((prev) => ({ ...prev, branches: [] }));
              const p = new URLSearchParams(searchParams.toString());
              p.delete("branchId");
              p.delete("branchName");
              p.set("tab", "members");
              const qs = p.toString();
              router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
            }}
          >
            Clear branch filter
          </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Selection Mode Bar */}
      {selectionMode && (
        <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1"
              onClick={handleSelectAll}
            >
              {selectedIds.size === filteredMembers.length ? (
                <CheckSquare className="h-4 w-4" />
              ) : (
                <Square className="h-4 w-4" />
              )}
              {selectedIds.size === filteredMembers.length ? "Deselect all" : "Select all"}
            </Button>
            <span className="text-sm text-muted-foreground">
              {selectedIds.size} of {filteredMembers.length} selected
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="default"
              size="sm"
              disabled={selectedIds.size === 0}
              onClick={() => setShowBulkDialog(true)}
            >
              <Building2 className="h-4 w-4 mr-1" />
              Bulk branch action
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={exitSelectionMode}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Search, Filter Toggle & Stats */}
      <TeamToolbar
        meta={
          filteredMembers.length === members.length
            ? `${members.length} member${members.length !== 1 ? "s" : ""} in this organization`
            : `Showing ${filteredMembers.length} of ${members.length} members`
        }
        actions={
          (currentUserRole === "owner" || currentUserRole === "admin") && !selectionMode ? (
            <Button size="sm" onClick={() => setShowInviteDialog(true)}>
              <UserPlus className="mr-2 h-4 w-4" />
              Invite member
            </Button>
          ) : null
        }
      >
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 pl-9"
            aria-label="Search members"
          />
        </div>
        <Button
          variant={showFiltersPanel || activeFilterCount > 0 ? "secondary" : "outline"}
          size="sm"
          className="h-9 gap-1"
          onClick={() => setShowFilters(!showFilters)}
          aria-expanded={showFiltersPanel}
        >
          <Filter className="h-4 w-4" />
          Filters
          {activeFilterCount > 0 && (
            <Badge variant="default" className="ml-1 h-5 px-1.5 text-xs">
              {activeFilterCount}
            </Badge>
          )}
        </Button>
        {canBulkEdit && !selectionMode && members.length > 1 && (
          <Button
            variant="outline"
            size="sm"
            className="h-9"
            onClick={() => setSelectionMode(true)}
          >
            <CheckSquare className="h-4 w-4 mr-1" />
            Select
          </Button>
        )}
      </TeamToolbar>

      {showFiltersPanel && (
        <TeamFilterPanel
          onClose={urlBranchFilterActive ? undefined : () => setShowFilters(false)}
        >
          <MemberFilters
            branches={availableBranches}
            filters={filtersForUi}
            onFiltersChange={setFilters}
          />
        </TeamFilterPanel>
      )}

      {/* Members List */}
      {filteredMembers.length === 0 ? (
        <TeamEmptyState
          icon={Users}
          title={search || activeFilterCount > 0 ? "No matching members" : "No members yet"}
          description={
            search || activeFilterCount > 0
              ? "Try adjusting your search or filters to find team members."
              : "Invite colleagues to collaborate on boards and tasks."
          }
          action={
            search || activeFilterCount > 0 ? undefined : (
              (currentUserRole === "owner" || currentUserRole === "admin") ? (
                <Button onClick={() => setShowInviteDialog(true)}>
                  <UserPlus className="mr-2 h-4 w-4" />
                  Invite member
                </Button>
              ) : undefined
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
          {filteredMembers
            // Collaborators are managed from the COLLABORATE section, not the team list
            .filter((m) => m.role !== "collaborator")
            .map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              currentUserRole={currentUserRole}
              selectionMode={selectionMode}
              isSelected={selectedIds.has(member.id)}
              onSelect={handleSelect}
              onRoleChange={handleRoleChange}
              onRemove={setMemberToRemove}
              onManageBranches={setMemberToManageBranches}
              isUpdating={updateRole.isPending}
              highlighted={highlightedMemberId === member.id}
            />
          ))}
        </motion.div>
      )}

      {/* Remove Confirmation Dialog */}
      <InviteMemberDialog
        orgId={orgId}
        open={showInviteDialog}
        onOpenChange={setShowInviteDialog}
      />

      <Dialog open={!!memberToRemove} onOpenChange={() => setMemberToRemove(null)}>
        <DialogContent className={teamDialogContentClass}>
          <TeamDialogHeader
            icon={UserMinus}
            title="Remove team member?"
            description={
              <>
                Are you sure you want to remove{" "}
                <span className="font-medium text-foreground">
                  {getMemberLabel(memberToRemove?.displayName, memberToRemove?.email)}
                </span>{" "}
                from the team? They will lose access to all organization workspaces.
              </>
            }
          />
          <TeamDialogFooter>
            <Button variant="outline" onClick={() => setMemberToRemove(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleRemove}
              loading={removeMember.isPending}
              loadingText="Removing..."
            >
              Remove member
            </Button>
          </TeamDialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manage Branches Dialog */}
      <ManageMemberBranchesDialog
        orgId={orgId}
        member={memberToManageBranches}
        open={!!memberToManageBranches}
        onOpenChange={(open) => !open && setMemberToManageBranches(null)}
      />

      {/* Bulk Assign Dialog */}
      <BulkAssignDialog
        orgId={orgId}
        selectedMemberIds={Array.from(selectedIds)}
        open={showBulkDialog}
        onOpenChange={setShowBulkDialog}
        onComplete={exitSelectionMode}
      />
    </div>
  );
}

