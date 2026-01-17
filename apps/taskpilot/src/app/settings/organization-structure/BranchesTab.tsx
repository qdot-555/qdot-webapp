"use client";

import { useState, useMemo } from "react";
import { motion, Reorder } from "framer-motion";
import {
  Building2,
  Plus,
  Search,
  MoreHorizontal,
  Edit,
  Trash2,
  Users,
  ChevronRight,
  ChevronDown,
  Filter,
  MapPin,
  Layers,
  GripVertical,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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
import { staggerContainer, staggerItem, fadeInUp } from "@/lib/animations";
import {
  useBranches,
  useDeleteBranch,
  useReorderBranches,
  type Branch,
} from "@/lib/hooks/useBranches";
import BranchDialog from "./BranchDialog";
import { cn } from "@/lib/utils";

// ============================================================================
// Types & Constants
// ============================================================================

type BranchType = "all" | "department" | "office" | "team" | "custom";

const branchTypeConfig = {
  department: { icon: Building2, color: "text-blue-500", bg: "bg-blue-500/10" },
  office: { icon: MapPin, color: "text-green-500", bg: "bg-green-500/10" },
  team: { icon: Users, color: "text-purple-500", bg: "bg-purple-500/10" },
  custom: { icon: Layers, color: "text-orange-500", bg: "bg-orange-500/10" },
};

interface BranchesTabProps {
  orgId: string;
}

// ============================================================================
// Empty State Component
// ============================================================================

function EmptyState({ onCreateBranch }: { onCreateBranch: () => void }) {
  return (
    <motion.div
      variants={fadeInUp}
      initial="hidden"
      animate="visible"
      className="flex flex-col items-center justify-center py-16 px-4 text-center"
    >
      <div className="rounded-full bg-muted p-4 mb-4">
        <Building2 className="h-8 w-8 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold mb-2">No branches yet</h3>
      <p className="text-muted-foreground mb-6 max-w-sm">
        Create branches to organize your team into departments, offices, teams, or custom groups.
      </p>
      <Button onClick={onCreateBranch}>
        <Plus className="mr-2 h-4 w-4" />
        Create First Branch
      </Button>
    </motion.div>
  );
}

// ============================================================================
// Loading State Component
// ============================================================================

function LoadingSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-10 w-32" />
      </div>
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 w-full" />
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// Branch Card Component
// ============================================================================

interface BranchCardProps {
  branch: Branch;
  allBranchChildren: Map<string, Branch[]>;
  onEdit: (branch: Branch) => void;
  onDelete: (branch: Branch) => void;
  onViewMembers: (branch: Branch) => void;
  isReordering: boolean;
}

function BranchCard({
  branch,
  allBranchChildren,
  onEdit,
  onDelete,
  onViewMembers,
  isReordering,
}: BranchCardProps) {
  const [expanded, setExpanded] = useState(false);
  const config = branchTypeConfig[branch.type];
  const Icon = config.icon;
  // Look up children for THIS branch from the map
  const childBranches = allBranchChildren.get(branch.id) || [];
  const hasChildren = childBranches.length > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      layout
    >
      <Card className={cn(
        "transition-all hover:shadow-md",
        isReordering && "cursor-grab active:cursor-grabbing",
        !branch.isActive && "opacity-60"
      )}>
        <CardContent className="p-4">
          <div className="flex items-center gap-3">
            {/* Drag Handle */}
            {isReordering && (
              <GripVertical className="h-5 w-5 text-muted-foreground flex-shrink-0" />
            )}

            {/* Expand/Collapse for children */}
            {hasChildren ? (
              <button
                onClick={() => setExpanded(!expanded)}
                className="p-1 hover:bg-muted rounded transition-colors"
              >
                {expanded ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </button>
            ) : (
              <div className="w-6" />
            )}

            {/* Icon */}
            <div className={cn("p-2 rounded-lg", config.bg)}>
              <Icon className={cn("h-5 w-5", config.color)} />
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="font-medium truncate">{branch.name}</h4>
                {!branch.isActive && (
                  <Badge variant="secondary" className="text-xs">Inactive</Badge>
                )}
              </div>
              {branch.description && (
                <p className="text-sm text-muted-foreground truncate">
                  {branch.description}
                </p>
              )}
            </div>

            {/* Stats */}
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              <div className="flex items-center gap-1">
                <Users className="h-4 w-4" />
                <span>{branch.memberCount}</span>
              </div>
              {hasChildren && (
                <Badge variant="outline" className="text-xs">
                  {childBranches.length} sub-branches
                </Badge>
              )}
              <Badge variant="outline" className="capitalize text-xs">
                {branch.type}
              </Badge>
            </div>

            {/* Actions */}
            {!isReordering && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => onViewMembers(branch)}>
                    <Users className="mr-2 h-4 w-4" />
                    View Members
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onEdit(branch)}>
                    <Edit className="mr-2 h-4 w-4" />
                    Edit Branch
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => onDelete(branch)}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Delete Branch
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>

          {/* Child Branches */}
          {expanded && hasChildren && (
            <motion.div
              variants={staggerContainer}
              initial="hidden"
              animate="visible"
              className="mt-3 ml-8 pl-4 border-l-2 border-muted space-y-2"
            >
              {childBranches.map((child) => (
                <BranchCard
                  key={child.id}
                  branch={child}
                  allBranchChildren={allBranchChildren}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onViewMembers={onViewMembers}
                  isReordering={isReordering}
                />
              ))}
            </motion.div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}


// ============================================================================
// Delete Confirmation Dialog
// ============================================================================

interface DeleteDialogProps {
  branch: Branch | null;
  childBranchCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isPending: boolean;
  error: string | null;
}

function DeleteConfirmDialog({
  branch,
  childBranchCount,
  open,
  onOpenChange,
  onConfirm,
  isPending,
  error,
}: DeleteDialogProps) {
  const hasChildren = childBranchCount > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Delete Branch
          </DialogTitle>
          <DialogDescription asChild>
            <div>
              Are you sure you want to delete <strong>{branch?.name}</strong>?
              {branch && branch.memberCount > 0 && (
                <span className="block mt-2 text-amber-600 dark:text-amber-400">
                  This branch has {branch.memberCount} member(s) who will be unassigned.
                </span>
              )}
              {hasChildren && (
                <span className="block mt-2 text-destructive font-medium">
                  ⚠️ This branch has {childBranchCount} sub-branch{childBranchCount !== 1 ? 'es' : ''}.
                  You must delete or reassign all sub-branches before deleting this branch.
                </span>
              )}
            </div>
          </DialogDescription>
        </DialogHeader>

        {/* Error Display */}
        {error && (
          <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
              <div>
                <p className="font-medium">Unable to delete branch</p>
                <p className="mt-1 text-destructive/80">{error}</p>
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={isPending || hasChildren}
            title={hasChildren ? "Cannot delete branch with sub-branches" : undefined}
          >
            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Delete Branch
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export default function BranchesTab({ orgId }: BranchesTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<BranchType>("all");
  const [showDialog, setShowDialog] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [deletingBranch, setDeletingBranch] = useState<Branch | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isReordering, setIsReordering] = useState(false);

  const { data, isLoading, error } = useBranches(orgId, { includeInactive: true });
  const deleteBranch = useDeleteBranch(orgId);
  const reorderBranches = useReorderBranches(orgId);

  const branches = data?.branches || [];

  // Filter and organize branches
  const { filteredBranches, topLevelBranches, branchChildren } = useMemo(() => {
    let filtered = branches;

    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (b) =>
          b.name.toLowerCase().includes(query) ||
          b.description?.toLowerCase().includes(query)
      );
    }

    // Type filter
    if (typeFilter !== "all") {
      filtered = filtered.filter((b) => b.type === typeFilter);
    }

    // Create a set of valid branch IDs for quick lookup
    const filteredBranchIds = new Set(filtered.map((b) => b.id));

    // Organize into hierarchy
    const childMap = new Map<string, Branch[]>();
    const topLevel: Branch[] = [];

    filtered.forEach((branch) => {
      // A branch is top-level if:
      // 1. It has no parent (parentBranchId is null/undefined), OR
      // 2. Its parent doesn't exist in the filtered list (orphan branch)
      const isTopLevel = !branch.parentBranchId || !filteredBranchIds.has(branch.parentBranchId);

      if (isTopLevel) {
        topLevel.push(branch);
      } else {
        const children = childMap.get(branch.parentBranchId!) || [];
        children.push(branch);
        childMap.set(branch.parentBranchId!, children);
      }
    });

    // Sort by position
    topLevel.sort((a, b) => a.position - b.position);
    childMap.forEach((children) => {
      children.sort((a, b) => a.position - b.position);
    });

    return {
      filteredBranches: filtered,
      topLevelBranches: topLevel,
      branchChildren: childMap,
    };
  }, [branches, searchQuery, typeFilter]);

  const handleCreateBranch = () => {
    setEditingBranch(null);
    setShowDialog(true);
  };

  const handleEditBranch = (branch: Branch) => {
    setEditingBranch(branch);
    setShowDialog(true);
  };

  const handleDeleteBranch = (branch: Branch) => {
    setDeleteError(null); // Clear any previous error
    setDeletingBranch(branch);
  };

  const handleConfirmDelete = async () => {
    if (!deletingBranch) return;
    setDeleteError(null);
    try {
      await deleteBranch.mutateAsync(deletingBranch.id);
      setDeletingBranch(null);
    } catch (err) {
      // Show error in dialog - the toast will also show from the mutation
      const errorMessage = err instanceof Error ? err.message : "Failed to delete branch";
      setDeleteError(errorMessage);
    }
  };

  const handleCloseDeleteDialog = (open: boolean) => {
    if (!open) {
      setDeletingBranch(null);
      setDeleteError(null);
    }
  };

  // Get child branch count for delete dialog
  const deletingBranchChildCount = deletingBranch
    ? (branchChildren.get(deletingBranch.id)?.length || 0)
    : 0;

  const handleViewMembers = (branch: Branch) => {
    // Navigate to team settings with branch filter applied
    const params = new URLSearchParams({
      tab: "members",
      branchId: branch.id,
      branchName: branch.name,
    });
    window.location.href = `/settings/team?${params.toString()}`;
  };

  const handleReorder = async (newOrder: Branch[]) => {
    // Update positions for reordered branches
    const updates = newOrder.map((branch, index) => ({
      branchId: branch.id,
      position: index,
    }));

    try {
      await reorderBranches.mutateAsync(updates);
    } catch {
      // Error handled by mutation
    }
  };

  if (isLoading) {
    return <LoadingSkeleton />;
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <AlertTriangle className="h-8 w-8 text-destructive mb-4" />
        <h3 className="text-lg font-semibold mb-2">Failed to load branches</h3>
        <p className="text-muted-foreground">
          {error instanceof Error ? error.message : "An error occurred"}
        </p>
      </div>
    );
  }

  if (branches.length === 0) {
    return (
      <>
        <EmptyState onCreateBranch={handleCreateBranch} />
        <BranchDialog
          orgId={orgId}
          open={showDialog}
          onOpenChange={setShowDialog}
          branch={editingBranch}
          parentBranches={branches}
        />
      </>
    );
  }

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="space-y-6"
    >
      {/* Header with Search, Filter, and Actions */}
      <motion.div variants={staggerItem} className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search branches..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-2">
          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as BranchType)}>
            <SelectTrigger className="w-40">
              <Filter className="mr-2 h-4 w-4" />
              <SelectValue placeholder="Filter type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              <SelectItem value="department">Departments</SelectItem>
              <SelectItem value="office">Offices</SelectItem>
              <SelectItem value="team">Teams</SelectItem>
              <SelectItem value="custom">Custom</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={handleCreateBranch}>
            <Plus className="mr-2 h-4 w-4" />
            <span className="hidden sm:inline">New Branch</span>
          </Button>
        </div>
      </motion.div>

      {/* Stats Summary */}
      <motion.div variants={staggerItem}>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Object.entries(branchTypeConfig).map(([type, config]) => {
            const count = branches.filter((b) => b.type === type).length;
            const Icon = config.icon;
            return (
              <Card key={type} className="p-4">
                <div className="flex items-center gap-3">
                  <div className={cn("p-2 rounded-lg", config.bg)}>
                    <Icon className={cn("h-4 w-4", config.color)} />
                  </div>
                  <div>
                    <p className="text-2xl font-bold">{count}</p>
                    <p className="text-xs text-muted-foreground capitalize">{type}s</p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </motion.div>

      {/* Branches List */}
      <motion.div variants={staggerItem}>
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Organization Structure</CardTitle>
                <CardDescription>
                  {filteredBranches.length} branch{filteredBranches.length !== 1 ? "es" : ""} found
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsReordering(!isReordering)}
              >
                <GripVertical className="mr-2 h-4 w-4" />
                {isReordering ? "Done" : "Reorder"}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {filteredBranches.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No branches match your search criteria.
              </div>
            ) : isReordering ? (
              <Reorder.Group
                axis="y"
                values={topLevelBranches}
                onReorder={handleReorder}
                className="space-y-3"
              >
                {topLevelBranches.map((branch) => (
                  <Reorder.Item key={branch.id} value={branch}>
                    <BranchCard
                      branch={branch}
                      allBranchChildren={branchChildren}
                      onEdit={handleEditBranch}
                      onDelete={handleDeleteBranch}
                      onViewMembers={handleViewMembers}
                      isReordering={isReordering}
                    />
                  </Reorder.Item>
                ))}
              </Reorder.Group>
            ) : (
              <div className="space-y-3">
                {topLevelBranches.map((branch) => (
                  <BranchCard
                    key={branch.id}
                    branch={branch}
                    allBranchChildren={branchChildren}
                    onEdit={handleEditBranch}
                    onDelete={handleDeleteBranch}
                    onViewMembers={handleViewMembers}
                    isReordering={isReordering}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {/* Dialogs */}
      <BranchDialog
        orgId={orgId}
        open={showDialog}
        onOpenChange={setShowDialog}
        branch={editingBranch}
        parentBranches={branches}
      />

      <DeleteConfirmDialog
        branch={deletingBranch}
        childBranchCount={deletingBranchChildCount}
        open={!!deletingBranch}
        onOpenChange={handleCloseDeleteDialog}
        onConfirm={handleConfirmDelete}
        isPending={deleteBranch.isPending}
        error={deleteError}
      />
    </motion.div>
  );
}


