"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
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
  MapPin,
  Layers,
  GripVertical,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
import { staggerContainer, staggerItem } from "@/lib/animations";
import {
  useBranches,
  useDeleteBranch,
  useReorderBranches,
  type Branch,
} from "@/lib/hooks/useBranches";
import BranchDialog from "./BranchDialog";
import {
  StructureEmptyState,
  StructureListRow,
  StructurePanel,
  StructureToolbar,
  StructureTypeChip,
} from "./structure-ui";
import { cn } from "@/lib/utils";

type BranchType = "all" | "department" | "office" | "team" | "custom";

const branchTypeConfig = {
  department: {
    icon: Building2,
    label: "Dept",
    chipLabel: "Departments",
    color: "text-blue-500",
    bg: "bg-blue-500/10",
  },
  office: {
    icon: MapPin,
    label: "Office",
    chipLabel: "Offices",
    color: "text-green-500",
    bg: "bg-green-500/10",
  },
  team: {
    icon: Users,
    label: "Team",
    chipLabel: "Teams",
    color: "text-purple-500",
    bg: "bg-purple-500/10",
  },
  custom: {
    icon: Layers,
    label: "Custom",
    chipLabel: "Custom",
    color: "text-orange-500",
    bg: "bg-orange-500/10",
  },
} as const;

interface BranchesTabProps {
  orgId: string;
}

interface BranchRowProps {
  branch: Branch;
  childBranches: Branch[];
  allBranchChildren: Map<string, Branch[]>;
  depth: number;
  onEdit: (branch: Branch) => void;
  onDelete: (branch: Branch) => void;
  onViewMembers: (branch: Branch) => void;
  isReordering: boolean;
}

function BranchRow({
  branch,
  childBranches,
  allBranchChildren,
  depth,
  onEdit,
  onDelete,
  onViewMembers,
  isReordering,
}: BranchRowProps) {
  const [expanded, setExpanded] = useState(depth === 0);
  const config = branchTypeConfig[branch.type];
  const Icon = config.icon;
  const hasChildren = childBranches.length > 0;

  return (
    <div className="space-y-2">
      <StructureListRow depth={depth}>
        <div
          className={cn(
            "flex items-center gap-2 px-3 py-2.5 sm:gap-3 sm:px-4",
            isReordering && "cursor-grab active:cursor-grabbing"
          )}
        >
          {isReordering ? (
            <GripVertical className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : hasChildren ? (
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
              aria-expanded={expanded}
              aria-label={expanded ? "Collapse" : "Expand"}
            >
              {expanded ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </button>
          ) : (
            <span className="w-7 shrink-0" aria-hidden="true" />
          )}

          <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", config.bg)}>
            <Icon className={cn("h-4 w-4", config.color)} aria-hidden="true" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-medium">{branch.name}</p>
              {!branch.isActive ? (
                <Badge variant="secondary" className="h-5 text-[10px] font-normal">
                  Inactive
                </Badge>
              ) : null}
            </div>
            {branch.description ? (
              <p className="truncate text-xs text-muted-foreground">{branch.description}</p>
            ) : null}
          </div>

          <div className="hidden items-center gap-3 text-xs text-muted-foreground sm:flex">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              {branch.memberCount}
            </span>
            {hasChildren ? (
              <span className="tabular-nums">{childBranches.length} nested</span>
            ) : null}
            <Badge variant="outline" className="h-5 capitalize font-normal">
              {branch.type}
            </Badge>
          </div>

          {!isReordering ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  aria-label={`Actions for ${branch.name}`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => onViewMembers(branch)}>
                  <Users className="mr-2 h-4 w-4" />
                  View members
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onEdit(branch)}>
                  <Edit className="mr-2 h-4 w-4" />
                  Edit branch
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => onDelete(branch)}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete branch
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </StructureListRow>

      {expanded && hasChildren ? (
        <div className="space-y-2">
          {childBranches.map((child) => (
            <BranchRow
              key={child.id}
              branch={child}
              childBranches={allBranchChildren.get(child.id) || []}
              allBranchChildren={allBranchChildren}
              depth={depth + 1}
              onEdit={onEdit}
              onDelete={onDelete}
              onViewMembers={onViewMembers}
              isReordering={isReordering}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function DeleteConfirmDialog({
  branch,
  childBranchCount,
  open,
  onOpenChange,
  onConfirm,
  isPending,
  error,
}: {
  branch: Branch | null;
  childBranchCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isPending: boolean;
  error: string | null;
}) {
  const hasChildren = childBranchCount > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Delete branch?
          </DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>
                Remove <span className="font-medium text-foreground">{branch?.name}</span> from
                your organization structure?
              </p>
              {branch && branch.memberCount > 0 ? (
                <p className="text-amber-700 dark:text-amber-300">
                  {branch.memberCount} member{branch.memberCount !== 1 ? "s" : ""} will be
                  unassigned from this branch.
                </p>
              ) : null}
              {hasChildren ? (
                <p className="text-destructive">
                  Delete or move {childBranchCount} nested branch
                  {childBranchCount !== 1 ? "es" : ""} first.
                </p>
              ) : null}
            </div>
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter className="gap-2 sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={onConfirm}
            loading={isPending}
            loadingText="Deleting…"
            disabled={isPending || hasChildren}
          >
            Delete branch
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-[4.5rem] w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}

export default function BranchesTab({ orgId }: BranchesTabProps) {
  const router = useRouter();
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

  const typeCounts = useMemo(() => {
    const counts = { department: 0, office: 0, team: 0, custom: 0 };
    for (const b of branches) {
      counts[b.type] += 1;
    }
    return counts;
  }, [branches]);

  const { filteredBranches, topLevelBranches, branchChildren } = useMemo(() => {
    let filtered = branches;

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (b) =>
          b.name.toLowerCase().includes(query) ||
          b.description?.toLowerCase().includes(query)
      );
    }

    if (typeFilter !== "all") {
      filtered = filtered.filter((b) => b.type === typeFilter);
    }

    const filteredBranchIds = new Set(filtered.map((b) => b.id));
    const childMap = new Map<string, Branch[]>();
    const topLevel: Branch[] = [];

    filtered.forEach((branch) => {
      const isTopLevel =
        !branch.parentBranchId || !filteredBranchIds.has(branch.parentBranchId);

      if (isTopLevel) {
        topLevel.push(branch);
      } else {
        const children = childMap.get(branch.parentBranchId!) || [];
        children.push(branch);
        childMap.set(branch.parentBranchId!, children);
      }
    });

    topLevel.sort((a, b) => a.position - b.position);
    childMap.forEach((children) => children.sort((a, b) => a.position - b.position));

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

  const handleViewMembers = (branch: Branch) => {
    const params = new URLSearchParams({
      tab: "members",
      branchId: branch.id,
      branchName: branch.name,
    });
    router.push(`/settings/team?${params.toString()}`);
  };

  const handleReorder = async (newOrder: Branch[]) => {
    await reorderBranches.mutateAsync(
      newOrder.map((branch, index) => ({ branchId: branch.id, position: index }))
    );
  };

  if (isLoading) return <LoadingSkeleton />;

  if (error) {
    return (
      <StructureEmptyState
        icon={AlertTriangle}
        title="Couldn't load branches"
        description={error instanceof Error ? error.message : "Something went wrong. Try again."}
      />
    );
  }

  if (branches.length === 0) {
    return (
      <>
        <StructureEmptyState
          icon={Building2}
          title="Build your organization structure"
          description="Branches group your team by department, office, or team. You'll need at least one before inviting members."
          action={
            <Button onClick={handleCreateBranch}>
              <Plus className="mr-2 h-4 w-4" />
              Create first branch
            </Button>
          }
        />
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

  const listMeta =
    filteredBranches.length === branches.length
      ? `${branches.length} branch${branches.length !== 1 ? "es" : ""} · drag to reorder top-level units`
      : `Showing ${filteredBranches.length} of ${branches.length}`;

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="space-y-4"
    >
      <motion.div variants={staggerItem}>
        <StructureToolbar
          actions={
            <>
              <Button
                variant={isReordering ? "secondary" : "outline"}
                size="sm"
                onClick={() => setIsReordering(!isReordering)}
              >
                <GripVertical className="mr-2 h-4 w-4" />
                {isReordering ? "Done" : "Reorder"}
              </Button>
              <Button size="sm" onClick={handleCreateBranch}>
                <Plus className="mr-2 h-4 w-4" />
                New branch
              </Button>
            </>
          }
        >
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              placeholder="Search branches…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 pl-9"
              aria-label="Search branches"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <StructureTypeChip
              label="All"
              count={branches.length}
              active={typeFilter === "all"}
              onClick={() => setTypeFilter("all")}
              icon={Layers}
            />
            {(Object.keys(branchTypeConfig) as Array<keyof typeof branchTypeConfig>).map((type) => {
              const cfg = branchTypeConfig[type];
              return (
                <StructureTypeChip
                  key={type}
                  label={cfg.label}
                  count={typeCounts[type]}
                  active={typeFilter === type}
                  onClick={() => setTypeFilter(type)}
                  icon={cfg.icon}
                  iconClassName={cfg.color}
                />
              );
            })}
          </div>
        </StructureToolbar>
      </motion.div>

      <motion.div variants={staggerItem}>
        <StructurePanel
          title="Branches"
          description={listMeta}
          action={
            isReordering ? (
              <Badge variant="secondary" className="font-normal">
                Drag rows to reorder
              </Badge>
            ) : null
          }
        >
          {filteredBranches.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              No branches match your search.{" "}
              <button
                type="button"
                className="font-medium text-primary hover:underline"
                onClick={() => {
                  setSearchQuery("");
                  setTypeFilter("all");
                }}
              >
                Clear filters
              </button>
            </div>
          ) : isReordering ? (
            <Reorder.Group
              axis="y"
              values={topLevelBranches}
              onReorder={handleReorder}
              className="space-y-2"
            >
              {topLevelBranches.map((branch) => (
                <Reorder.Item key={branch.id} value={branch}>
                  <BranchRow
                    branch={branch}
                    childBranches={branchChildren.get(branch.id) || []}
                    allBranchChildren={branchChildren}
                    depth={0}
                    onEdit={(b) => {
                      setEditingBranch(b);
                      setShowDialog(true);
                    }}
                    onDelete={(b) => {
                      setDeleteError(null);
                      setDeletingBranch(b);
                    }}
                    onViewMembers={handleViewMembers}
                    isReordering
                  />
                </Reorder.Item>
              ))}
            </Reorder.Group>
          ) : (
            <div className="space-y-2">
              {topLevelBranches.map((branch) => (
                <BranchRow
                  key={branch.id}
                  branch={branch}
                  childBranches={branchChildren.get(branch.id) || []}
                  allBranchChildren={branchChildren}
                  depth={0}
                  onEdit={(b) => {
                    setEditingBranch(b);
                    setShowDialog(true);
                  }}
                  onDelete={(b) => {
                    setDeleteError(null);
                    setDeletingBranch(b);
                  }}
                  onViewMembers={handleViewMembers}
                  isReordering={false}
                />
              ))}
            </div>
          )}
        </StructurePanel>
      </motion.div>

      <p className="text-center text-xs text-muted-foreground">
        Assign people to branches from{" "}
        <button
          type="button"
          className="font-medium text-primary hover:underline"
          onClick={() => router.push("/settings/team?tab=members")}
        >
          Team Management → Members
        </button>
      </p>

      <BranchDialog
        orgId={orgId}
        open={showDialog}
        onOpenChange={setShowDialog}
        branch={editingBranch}
        parentBranches={branches}
      />

      <DeleteConfirmDialog
        branch={deletingBranch}
        childBranchCount={
          deletingBranch ? branchChildren.get(deletingBranch.id)?.length || 0 : 0
        }
        open={!!deletingBranch}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingBranch(null);
            setDeleteError(null);
          }
        }}
        onConfirm={async () => {
          if (!deletingBranch) return;
          setDeleteError(null);
          try {
            await deleteBranch.mutateAsync(deletingBranch.id);
            setDeletingBranch(null);
          } catch (err) {
            setDeleteError(err instanceof Error ? err.message : "Failed to delete branch");
          }
        }}
        isPending={deleteBranch.isPending}
        error={deleteError}
      />
    </motion.div>
  );
}
