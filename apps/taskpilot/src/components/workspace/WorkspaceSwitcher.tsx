"use client";

import * as React from "react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Check,
  ChevronDown,
  Building2,
  User,
  Search,
  Plus,
  Settings,
  Users,
  GitBranch,
  LayoutGrid,
  Link2,
  Mail,
  Handshake,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  dropdownVariants,
  staggerContainer,
  staggerItem,
  fadeInScale,
} from "@/lib/animations";
import { useWorkspaces, useSwitchWorkspace, type Workspace } from "@/lib/hooks/useWorkspaces";
import { usePendingInvitations } from "@/lib/hooks/useInvitations";
import { useQuery } from "@tanstack/react-query";
import type { CollaborationPartner } from "@/lib/tasks/collaboration-partners";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { mayBeCollaborationPage, resolveCollaborationContext } from "@/lib/tasks/collaboration-context";
import CreateOrganizationDialog from "./CreateOrganizationDialog";
import { toast } from "sonner";
import { APP_ROUTES, orgSettingsHref } from "@/lib/app-routes";

// ============================================================================
// Sub-components
// ============================================================================

interface WorkspaceItemProps {
  workspace: Workspace;
  isActive: boolean;
  onSelect: () => void;
  onCopyLink?: () => void;
  onOpenSettings?: () => void;
  isSwitching: boolean;
  copiedId?: string | null;
}

// ============================================================================
// Organization Statistics Configuration
// ============================================================================

/**
 * Color and styling configuration for organization statistics
 * Uses colors consistent with the TaskPilot design system
 */
const statsConfig = {
  members: {
    icon: Users,
    label: "Team Members",
    description: "Active members in your organization",
    color: "text-blue-500 dark:text-blue-400",
    bgColor: "bg-blue-500/10 dark:bg-blue-500/20",
    hoverBg: "hover:bg-blue-500/15 dark:hover:bg-blue-500/25",
  },
  branches: {
    icon: GitBranch,
    label: "Branches",
    description: "Departments, offices & teams",
    color: "text-emerald-500 dark:text-emerald-400",
    bgColor: "bg-emerald-500/10 dark:bg-emerald-500/20",
    hoverBg: "hover:bg-emerald-500/15 dark:hover:bg-emerald-500/25",
  },
  boards: {
    icon: LayoutGrid,
    label: "Boards",
    description: "Task boards for your projects",
    color: "text-amber-500 dark:text-amber-400",
    bgColor: "bg-amber-500/10 dark:bg-amber-500/20",
    hoverBg: "hover:bg-amber-500/15 dark:hover:bg-amber-500/25",
  },
} as const;

type StatType = keyof typeof statsConfig;

interface StatItemProps {
  type: StatType;
  count: number;
}

/**
 * Single stat item with icon and count for organization statistics
 * Features color-coded icons, hover effects, and descriptive tooltips
 */
function StatItem({ type, count }: StatItemProps) {
  const config = statsConfig[type];
  const Icon = config.icon;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <motion.div
          className={cn(
            "flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors cursor-default",
            config.bgColor,
            config.hoverBg
          )}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.98 }}
        >
          <Icon className={cn("h-3 w-3", config.color)} />
          <span className={cn("text-[10px] font-semibold tabular-nums", config.color)}>
            {count}
          </span>
        </motion.div>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        className="text-xs px-3 py-2"
        sideOffset={4}
      >
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">{count} {config.label}</span>
          <span className="text-muted-foreground text-[10px]">{config.description}</span>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Organization statistics display component
 * Shows member, branch, and board counts as color-coded badges with icons
 * Only rendered for owner/admin users who have stats available
 */
function OrganizationStatsDisplay({ stats }: { stats: Workspace["stats"] }) {
  if (!stats) return null;

  return (
    <TooltipProvider delayDuration={200}>
      <motion.div
        className="flex items-center gap-1.5 mt-1.5"
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: 0.1 }}
      >
        <StatItem type="members" count={stats.memberCount} />
        <StatItem type="branches" count={stats.branchCount} />
        <StatItem type="boards" count={stats.boardCount} />
      </motion.div>
    </TooltipProvider>
  );
}

function WorkspaceItem({
  workspace,
  isActive,
  onSelect,
  onCopyLink,
  onOpenSettings,
  isSwitching,
  copiedId,
}: WorkspaceItemProps) {
  const Icon = workspace.type === "personal" ? User : Building2;
  const isCollaborator = workspace.role === "collaborator";
  const hasStats = workspace.type === "organization" && !isCollaborator && workspace.stats;
  const hasDeepLink = workspace.type === "organization" && !isCollaborator && workspace.deepLink;
  const isCopied = copiedId === workspace.id;
  const showOrgActions =
    workspace.type === "organization" && !isSwitching && (onOpenSettings || hasDeepLink);

  const handleCopyClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onCopyLink?.();
  };

  const handleSettingsClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onOpenSettings?.();
  };

  return (
    <motion.div
      variants={staggerItem}
      className="group relative"
    >
      <motion.button
        onClick={onSelect}
        disabled={isSwitching}
        className={cn(
          "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm",
          "transition-colors hover:bg-accent focus:bg-accent focus:outline-none",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          showOrgActions && "pr-16",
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
          {/* Organization Statistics (only for owner/admin users) */}
          {hasStats && <OrganizationStatsDisplay stats={workspace.stats} />}
        </div>
        {isSwitching && (
          <LoadingSpinner size="sm" className="text-muted-foreground" />
        )}
      </motion.button>

      {showOrgActions ? (
        <div className="absolute right-2 top-1/2 z-10 flex -translate-y-1/2 items-center gap-0.5">
          {onOpenSettings ? (
            <TooltipProvider delayDuration={300}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <motion.button
                    type="button"
                    onClick={handleSettingsClick}
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    aria-label={`Settings for ${workspace.name}`}
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-md",
                      "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity",
                      "hover:bg-accent-foreground/10 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Settings className="h-3.5 w-3.5" />
                  </motion.button>
                </TooltipTrigger>
                <TooltipContent side="left" className="text-xs">
                  Settings for {workspace.name}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : null}
          {hasDeepLink ? (
            <TooltipProvider delayDuration={300}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <motion.button
                    type="button"
                    onClick={handleCopyClick}
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    aria-label={`Copy link for ${workspace.name}`}
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-md",
                      "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity",
                      "hover:bg-accent-foreground/10",
                      isCopied && "text-green-500"
                    )}
                  >
                    {isCopied ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                  </motion.button>
                </TooltipTrigger>
                <TooltipContent side="left" className="text-xs">
                  {isCopied ? "Link copied!" : "Copy organization link"}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : null}
        </div>
      ) : null}
    </motion.div>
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
  const [targetSwitchId, setTargetSwitchId] = useState<string | null>(null);
  const [isRefreshPending, startRefreshTransition] = useTransition();
  const [showCreateOrgDialog, setShowCreateOrgDialog] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const openTaskId = searchParams?.get("task") ?? null;
  const onCollaborationPage = mayBeCollaborationPage(pathname);
  const { data, isLoading, error } = useWorkspaces();
  const { data: pendingInvitesData } = usePendingInvitations();
  const switchWorkspace = useSwitchWorkspace();

  const workspaces = useMemo(() => data?.workspaces || [], [data?.workspaces]);
  const activeWorkspaceId = data?.activeWorkspaceId;
  const pendingInvitations = pendingInvitesData?.invitations ?? [];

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
  const orgWorkspaces = filteredWorkspaces.filter(
    (w) => w.type === "organization" && w.role !== "collaborator"
  );
  // The active organization's collaboration partners (immediate neighbours, server-checked).
  const showPartners = activeWorkspace?.type === "organization" && activeWorkspace.role !== "collaborator";
  const { data: partnersData, isLoading: partnersLoading, refetch: refetchPartners } = useQuery({
    queryKey: ["collaborationPartners", activeWorkspaceId],
    queryFn: async (): Promise<{ partners: CollaborationPartner[] }> => {
      const res = await fetch("/api/collaborations");
      if (!res.ok) return { partners: [] };
      return res.json();
    },
    enabled: (open || onCollaborationPage) && Boolean(showPartners),
    staleTime: 1000 * 60,
  });
  // While a partner's screen, delegated board or delegated task is open, the dropdown names that
  // partner (an immediate neighbour from the server-checked list; neutral when it is ambiguous).
  const collaboration = useMemo(
    () => resolveCollaborationContext(pathname, openTaskId, showPartners ? partnersData?.partners ?? [] : []),
    [pathname, openTaskId, showPartners, partnersData]
  );
  const awayFromWorkspace = collaboration.kind !== "none";
  // A task accepted since the list was cached is not in it yet: re-check once per page.
  const recheckedFor = useRef<string | null>(null);
  useEffect(() => {
    const key = `${pathname}?${openTaskId ?? ""}`;
    if (!onCollaborationPage || !partnersData || collaboration.kind === "partner" || recheckedFor.current === key) return;
    recheckedFor.current = key;
    void refetchPartners();
  }, [onCollaborationPage, partnersData, collaboration.kind, pathname, openTaskId, refetchPartners]);
  const partners = useMemo(() => {
    const list = showPartners ? partnersData?.partners ?? [] : [];
    const q = search.trim().toLowerCase();
    return q ? list.filter((p) => p.name.toLowerCase().includes(q)) : list;
  }, [showPartners, partnersData, search]);

  const collaborationWorkspaces = filteredWorkspaces.filter(
    (w) => w.type === "organization" && w.role === "collaborator"
  );

  // Row spinner while mutate or soft refresh is in flight (NavigationProgress does not cover refresh).
  const switchingId =
    targetSwitchId != null &&
    (targetSwitchId !== activeWorkspaceId ||
      switchWorkspace.isPending ||
      isRefreshPending)
      ? targetSwitchId
      : null;

  const handleSelect = async (workspace: Workspace) => {
    if (workspace.id === activeWorkspaceId || switchingId) {
      setOpen(false);
      // Viewing a partner's work: choosing the own workspace goes back home (nothing to switch).
      if (workspace.id === activeWorkspaceId && awayFromWorkspace) router.push("/dashboard");
      return;
    }
    setTargetSwitchId(workspace.id);
    try {
      await switchWorkspace.mutateAsync(workspace.id);
      setOpen(false);
      startRefreshTransition(() => {
        if (workspace.role === "collaborator") {
          router.push("/board");
        } else if (typeof window !== "undefined" && window.location.pathname.startsWith("/board/")) {
          router.push("/dashboard");
        } else {
          router.refresh();
        }
      });
    } catch {
      setTargetSwitchId(null);
    }
  };

  const handleOpenSettings = (workspace: Workspace) => {
    if (workspace.type !== "organization") return;
    setOpen(false);
    // Do not switch the active workspace — scope settings via ?workspace=.
    router.push(orgSettingsHref(APP_ROUTES.ORG_SETTINGS_HUB, workspace.id));
  };

  const handleCopyDeepLink = async (workspace: Workspace) => {
    if (!workspace.deepLink) return;
    const url = `${window.location.origin}${workspace.deepLink}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(workspace.id);
    toast.success("Organization link copied!");
    setTimeout(() => setCopiedId(null), 2000);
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
          {isLoading || (onCollaborationPage && showPartners && partnersLoading) ? (
            <Skeleton className="h-4 w-24" />
          ) : collaboration.kind !== "none" ? (
            <div className="flex items-center gap-2" data-testid="switcher-collaboration-context">
              <div className="flex h-5 w-5 items-center justify-center rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Handshake className="h-3 w-3" />
              </div>
              <span className="max-w-[120px] truncate">
                {collaboration.kind === "partner" ? collaboration.partner.name : "Collaboration"}
              </span>
            </div>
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
          {pendingInvitations.length > 0 ? (
            <Badge
              variant="secondary"
              className="h-5 min-w-5 justify-center px-1.5 text-[10px] font-semibold"
            >
              {pendingInvitations.length}
            </Badge>
          ) : null}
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
                ) : filteredWorkspaces.length === 0 && pendingInvitations.length === 0 ? (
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
                            isActive={workspace.id === activeWorkspaceId && !awayFromWorkspace}
                            onSelect={() => handleSelect(workspace)}
                            isSwitching={switchingId === workspace.id}
                            copiedId={copiedId}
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
                            isActive={workspace.id === activeWorkspaceId && !awayFromWorkspace}
                            onSelect={() => handleSelect(workspace)}
                            onCopyLink={() => handleCopyDeepLink(workspace)}
                            onOpenSettings={() => handleOpenSettings(workspace)}
                            isSwitching={switchingId === workspace.id}
                            copiedId={copiedId}
                          />
                        ))}
                      </div>
                    )}

                    {/* Collaborator organizations of the active organization */}
                    {partners.length > 0 && (
                      <div data-testid="switcher-collaborators">
                        <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
                          Collaborators
                        </div>
                        {partners.map((p) => (
                          <Link
                            key={p.id}
                            href={`/collaborations/${p.id}`}
                            onClick={() => setOpen(false)}
                            aria-current={collaboration.kind === "partner" && collaboration.partner.id === p.id ? "page" : undefined}
                            className={cn(
                              "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent focus:bg-accent focus:outline-none",
                              collaboration.kind === "partner" && collaboration.partner.id === p.id && "bg-accent"
                            )}
                          >
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                              <Handshake className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="block truncate font-medium">{p.name}</span>
                              <span className="block text-xs text-muted-foreground">
                                {p.relation === "upstream" ? "Delegates to us" : p.relation === "downstream" ? "We delegate to them" : "Both directions"}
                                {" · "}
                                {p.taskCount} shared task{p.taskCount === 1 ? "" : "s"}
                              </span>
                            </div>
                            {collaboration.kind === "partner" && collaboration.partner.id === p.id ? (
                              <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                            ) : null}
                          </Link>
                        ))}
                      </div>
                    )}

                    {/* Collaborations Workspaces */}
                    {collaborationWorkspaces.length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
                          Collaborations
                        </div>
                        {collaborationWorkspaces.map((workspace) => (
                          <WorkspaceItem
                            key={workspace.id}
                            workspace={workspace}
                            isActive={workspace.id === activeWorkspaceId && !awayFromWorkspace}
                            onSelect={() => handleSelect(workspace)}
                            isSwitching={switchingId === workspace.id}
                            copiedId={copiedId}
                          />
                        ))}
                      </div>
                    )}

                    {/* Pending Invitations */}
                    {pendingInvitations.length > 0 && (
                      <div>
                        <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
                          Pending invitations ({pendingInvitations.length})
                        </div>
                        {pendingInvitations.map((inv) => (
                          <Link
                            key={inv.id}
                            href={inv.token ? `/invite/${inv.token}` : "/dashboard"}
                            onClick={() => setOpen(false)}
                            className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm hover:bg-accent transition-colors"
                          >
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                              <Mail className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="font-medium truncate">
                                {inv.organization?.name || "Organization"}
                              </p>
                              <p className="text-xs text-muted-foreground capitalize">
                                {inv.role} · Review invite
                              </p>
                            </div>
                          </Link>
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="border-t p-2 space-y-1">
                <motion.button
                  onClick={handleCreateOrg}
                  whileHover={{ x: 2 }}
                  whileTap={{ scale: 0.98 }}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  <span>Create organization</span>
                </motion.button>
                {activeWorkspace?.role !== "collaborator" && (
                  <Link
                    href={activeWorkspace?.type === "organization" ? "/settings/team" : "/settings"}
                    onClick={() => setOpen(false)}
                  >
                    <motion.div
                      whileHover={{ x: 2 }}
                      whileTap={{ scale: 0.98 }}
                      className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                    >
                      <Settings className="h-4 w-4" />
                      <span>
                        {activeWorkspace?.type === "organization"
                          ? "Organization Settings"
                          : "Workspace Settings"}
                      </span>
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

