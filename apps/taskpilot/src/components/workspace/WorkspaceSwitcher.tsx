"use client";

import * as React from "react";
import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Check,
  ChevronDown,
  Building2,
  User,
  Search,
  Plus,
  Settings,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  dropdownVariants,
  staggerContainer,
  staggerItem,
  fadeInScale,
} from "@/lib/animations";
import { useWorkspaces, useSwitchWorkspace, type Workspace } from "@/lib/hooks/useWorkspaces";
import Link from "next/link";
import CreateOrganizationDialog from "./CreateOrganizationDialog";

// ============================================================================
// Sub-components
// ============================================================================

interface WorkspaceItemProps {
  workspace: Workspace;
  isActive: boolean;
  onSelect: () => void;
  isSwitching: boolean;
}

function WorkspaceItem({ workspace, isActive, onSelect, isSwitching }: WorkspaceItemProps) {
  const Icon = workspace.type === "personal" ? User : Building2;
  
  return (
    <motion.button
      variants={staggerItem}
      onClick={onSelect}
      disabled={isSwitching}
      className={cn(
        "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm",
        "transition-colors hover:bg-accent focus:bg-accent focus:outline-none",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        isActive && "bg-accent"
      )}
      whileHover={{ x: 2 }}
      whileTap={{ scale: 0.98 }}
    >
      <div className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
        workspace.type === "personal" 
          ? "bg-primary/10 text-primary" 
          : "bg-blue-500/10 text-blue-600 dark:text-blue-400"
      )}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-medium truncate">{workspace.name}</span>
          {isActive && (
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
            >
              <Check className="h-4 w-4 text-primary shrink-0" />
            </motion.div>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="capitalize">{workspace.type}</span>
          {workspace.role && workspace.role !== "owner" && (
            <>
              <span>•</span>
              <Badge variant="outline" className="h-4 px-1 text-[10px] font-normal">
                {workspace.role}
              </Badge>
            </>
          )}
        </div>
      </div>
      {isSwitching && (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      )}
    </motion.button>
  );
}

function WorkspaceListSkeleton() {
  return (
    <div className="space-y-2 p-2">
      {[1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-2.5">
          <Skeleton className="h-8 w-8 rounded-md" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

interface WorkspaceSwitcherProps {
  className?: string;
}

export function WorkspaceSwitcher({ className }: WorkspaceSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [showCreateOrgDialog, setShowCreateOrgDialog] = useState(false);

  const { data, isLoading, error } = useWorkspaces();
  const switchWorkspace = useSwitchWorkspace();

  const workspaces = useMemo(() => data?.workspaces || [], [data?.workspaces]);
  const activeWorkspaceId = data?.activeWorkspaceId;

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId),
    [workspaces, activeWorkspaceId]
  );

  const filteredWorkspaces = useMemo(() => {
    if (!search.trim()) return workspaces;
    const query = search.toLowerCase();
    return workspaces.filter(
      (w) => w.name.toLowerCase().includes(query) || w.slug.toLowerCase().includes(query)
    );
  }, [workspaces, search]);

  const personalWorkspaces = filteredWorkspaces.filter((w) => w.type === "personal");
  const orgWorkspaces = filteredWorkspaces.filter((w) => w.type === "organization");

  // Check if user already has an organization (limit: 1 per user)
  const hasOrganization = orgWorkspaces.length > 0;

  const handleSelect = async (workspace: Workspace) => {
    if (workspace.id === activeWorkspaceId) {
      setOpen(false);
      return;
    }
    setSwitchingId(workspace.id);
    try {
      await switchWorkspace.mutateAsync(workspace.id);
      setOpen(false);
    } finally {
      setSwitchingId(null);
    }
  };

  const handleCreateOrg = () => {
    setOpen(false);
    setShowCreateOrgDialog(true);
  };

  const ActiveIcon = activeWorkspace?.type === "personal" ? User : Building2;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          role="combobox"
          aria-expanded={open}
          aria-label="Select workspace"
          className={cn(
            "h-9 justify-between gap-2 px-3 font-normal",
            "hover:bg-accent/50 data-[state=open]:bg-accent",
            className
          )}
        >
          {isLoading ? (
            <Skeleton className="h-4 w-24" />
          ) : activeWorkspace ? (
            <div className="flex items-center gap-2">
              <div className={cn(
                "flex h-5 w-5 items-center justify-center rounded",
                activeWorkspace.type === "personal"
                  ? "bg-primary/10 text-primary"
                  : "bg-blue-500/10 text-blue-600 dark:text-blue-400"
              )}>
                <ActiveIcon className="h-3 w-3" />
              </div>
              <span className="max-w-[120px] truncate">{activeWorkspace.name}</span>
            </div>
          ) : (
            <span className="text-muted-foreground">Select workspace</span>
          )}
          <ChevronDown className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180"
          )} />
        </Button>
      </PopoverTrigger>
      
      <AnimatePresence>
        {open && (
          <PopoverContent 
            className="w-72 p-0" 
            align="start"
            sideOffset={8}
            asChild
            forceMount
          >
            <motion.div
              variants={dropdownVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
            >
              {/* Search */}
              <div className="p-2 border-b">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search workspaces..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="h-8 pl-8 text-sm"
                    autoFocus
                  />
                </div>
              </div>

              {/* Workspace List */}
              <div className="max-h-[300px] overflow-y-auto">
                {isLoading ? (
                  <WorkspaceListSkeleton />
                ) : error ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">
                    Failed to load workspaces
                  </div>
                ) : filteredWorkspaces.length === 0 ? (
                  <motion.div 
                    variants={fadeInScale}
                    initial="hidden"
                    animate="visible"
                    className="p-4 text-center text-sm text-muted-foreground"
                  >
                    No workspaces found
                  </motion.div>
                ) : (
                  <motion.div
                    variants={staggerContainer}
                    initial="hidden"
                    animate="visible"
                    className="p-2 space-y-4"
                  >
                    {/* Personal Workspaces */}
                    {personalWorkspaces.length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
                          Personal
                        </div>
                        {personalWorkspaces.map((workspace) => (
                          <WorkspaceItem
                            key={workspace.id}
                            workspace={workspace}
                            isActive={workspace.id === activeWorkspaceId}
                            onSelect={() => handleSelect(workspace)}
                            isSwitching={switchingId === workspace.id}
                          />
                        ))}
                      </div>
                    )}

                    {/* Organization Workspaces */}
                    {orgWorkspaces.length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
                          Organizations
                        </div>
                        {orgWorkspaces.map((workspace) => (
                          <WorkspaceItem
                            key={workspace.id}
                            workspace={workspace}
                            isActive={workspace.id === activeWorkspaceId}
                            onSelect={() => handleSelect(workspace)}
                            isSwitching={switchingId === workspace.id}
                          />
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="border-t p-2 space-y-1">
                {!hasOrganization && (
                  <motion.button
                    onClick={handleCreateOrg}
                    whileHover={{ x: 2 }}
                    whileTap={{ scale: 0.98 }}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Create organization</span>
                  </motion.button>
                )}
                {activeWorkspace?.type === "organization" && (
                  <Link href="/settings/team" onClick={() => setOpen(false)}>
                    <motion.div
                      whileHover={{ x: 2 }}
                      whileTap={{ scale: 0.98 }}
                      className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                    >
                      <Settings className="h-4 w-4" />
                      <span>Organization Settings</span>
                    </motion.div>
                  </Link>
                )}
              </div>
            </motion.div>
          </PopoverContent>
        )}
      </AnimatePresence>

      {/* Create Organization Dialog */}
      <CreateOrganizationDialog
        open={showCreateOrgDialog}
        onOpenChange={setShowCreateOrgDialog}
      />
    </Popover>
  );
}

export default WorkspaceSwitcher;

