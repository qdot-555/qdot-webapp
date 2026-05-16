"use client";

import { useState, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Crown,
  Shield,
  User,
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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

// ============================================================================
// Types & Constants
// ============================================================================

type Role = "owner" | "admin" | "member" | "viewer";

interface Member {
  id: string;
  userId: string;
  email: string;
  displayName?: string;
  role: Role;
  joinedAt: string;
  branches?: MemberBranchInfo[];
}

const roleConfig: Record<Role, { label: string; icon: React.ComponentType<{ className?: string }>; color: string }> = {
  owner: { label: "Owner", icon: Crown, color: "text-amber-500" },
  admin: { label: "Admin", icon: Shield, color: "text-blue-500" },
  member: { label: "Member", icon: User, color: "text-green-500" },
  viewer: { label: "Viewer", icon: Eye, color: "text-gray-500" },
};

const defaultFilters: FilterState = {
  roles: [],
  branches: [],
  branchAssignment: "any",
};

// ============================================================================
// Sub-components
// ============================================================================

function getInitials(name: string, email: string): string {
  if (name) {
    return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
  }
  return email.slice(0, 2).toUpperCase();
}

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
}: MemberRowProps) {
  const [expanded, setExpanded] = useState(false);
  const config = roleConfig[member.role];
  const RoleIcon = config.icon;
  const canManage = currentUserRole === "owner" || (currentUserRole === "admin" && member.role !== "owner" && member.role !== "admin");
  const canChangeRole = currentUserRole === "owner" && member.role !== "owner";

  // Use inline branches from member data (fetched with includeBranches)
  const memberBranches = member.branches || [];

  return (
    <motion.div
      variants={staggerItem}
      className={cn(
        "rounded-lg border bg-card overflow-hidden",
        isSelected && "ring-2 ring-primary"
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
              {getInitials(member.displayName || "", member.email)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-medium truncate">
                {member.displayName || member.email.split("@")[0]}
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
            <p className="text-sm text-muted-foreground truncate">{member.email}</p>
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
                <Button variant="ghost" size="icon" className="h-8 w-8">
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
          m.email.toLowerCase().includes(query) ||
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

  if (isLoading) {
    return <MembersSkeleton />;
  }

  return (
    <div className="space-y-4">
      {/* Branch Filter Info Banner */}
      {initialBranchFilter &&
        urlBranchFilterActive &&
        effectiveBranchIds.includes(initialBranchFilter.branchId) && (
        <div className="flex items-center justify-between gap-4 p-3 rounded-lg border bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span className="text-sm font-medium text-blue-900 dark:text-blue-100">
              Viewing members of: <span className="font-semibold">{initialBranchFilter.branchName}</span>
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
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
            Clear filter
          </Button>
        </div>
      )}

      {/* Selection Mode Bar */}
      {selectionMode && (
        <div className="flex items-center justify-between gap-4 p-3 rounded-lg border bg-primary/5">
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
              {selectedIds.size} selected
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
              Bulk Branch Action
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={exitSelectionMode}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Search, Filter Toggle & Stats */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search members..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            <Button
              variant={showFilters || activeFilterCount > 0 ? "secondary" : "outline"}
              size="sm"
              className="h-9 gap-1"
              onClick={() => setShowFilters(!showFilters)}
            >
              <Filter className="h-4 w-4" />
              Filters
              {activeFilterCount > 0 && (
                <Badge variant="default" className="ml-1 h-5 px-1.5 text-xs">
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
            {canBulkEdit && !selectionMode && (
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
          </div>
          <p className="text-sm text-muted-foreground">
            {filteredMembers.length === members.length
              ? `${members.length} member${members.length !== 1 ? "s" : ""}`
              : `${filteredMembers.length} of ${members.length} members`}
          </p>
        </div>

        {/* Filter Bar */}
        {showFiltersPanel && (
          <MemberFilters
            branches={availableBranches}
            filters={filtersForUi}
            onFiltersChange={setFilters}
          />
        )}
      </div>

      {/* Members List */}
      {filteredMembers.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          {search || activeFilterCount > 0
            ? "No members match your filters"
            : "No members found"}
        </div>
      ) : (
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="space-y-3"
        >
          {filteredMembers.map((member) => (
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
            />
          ))}
        </motion.div>
      )}

      {/* Remove Confirmation Dialog */}
      <Dialog open={!!memberToRemove} onOpenChange={() => setMemberToRemove(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove team member?</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove{" "}
              <span className="font-medium text-foreground">
                {memberToRemove?.displayName || memberToRemove?.email}
              </span>{" "}
              from the team? They will lose access to all organization workspaces.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMemberToRemove(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleRemove}
              loading={removeMember.isPending}
              loadingText="Removing member..."
            >
              Remove
            </Button>
          </DialogFooter>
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

