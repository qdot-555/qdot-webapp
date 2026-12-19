"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import BoardSettingsSheet, { type BoardSettingsSaveResult } from "@/components/board/BoardSettingsSheet";
import { BoardToolbar, type BoardFilterChip } from "@/components/board/BoardToolbar";
import { DuplicateBoardDialog } from "@/components/board/DuplicateBoardDialog";
import {
  RelocateCompletedTaskDialog,
  fetchWorkspaceBoards,
  type RelocateBoardOption,
} from "@/components/board/RelocateCompletedTaskDialog";
import { BoardColumn } from "@/components/board/BoardColumn";
import { BoardDragOverlay } from "@/components/board/BoardDragOverlay";
import type { DelegationUploadedFile } from "@/components/board/DelegateTaskConfirmDialog";
import { TaskFormSheet } from "@/components/board/TaskFormSheet";
import { CustomerCredentialsDialog } from "@/components/credentials";
import { useCollaborators } from "@/lib/hooks/useCollaborators";
import {
  canManageCredentials,
  canViewCredentials,
  type OrgMembershipRole,
} from "@/lib/auth/roles";
import { FILE_EXPLORER_ENABLED_PUBLIC } from "@/lib/files/feature";
import type {
  ColumnDTO,
  TaskCustomerDTO,
  TaskDTO,
  Member,
  TaskSheetTab,
  TaskTimeSummary,
} from "@/components/board/board-types";
import { resolveTaskSheetNavigation, isTaskFullWindowView } from "@/components/board/task-sheet-navigation";
import {
  BOARD_SORT_DEFAULT,
  BOARD_SORT_KINDS,
  BOARD_SORT_LABELS,
  compareTasksForBoardSort,
  parseStoredColumnSorts,
  writeStoredColumnSorts,
  type BoardSortKind,
} from "@/lib/board-task-sort";
import {
  CARD_DENSITY_DEFAULT,
  isTaskCardExpanded,
  parseStoredCardDensity,
  writeStoredCardDensity,
  type CardDensity,
} from "@/lib/board-card-density";
import { useHydrated } from "@/lib/use-hydrated";
import { parseDurationInputToMinutes } from "@/lib/worklog/utils";
import { evaluateColumnTransition } from "@/lib/workflow-rules";
import {
  isDoneColumnKind,
  isBacklogColumnKind,
  completedAtForTransition,
  pickDefaultDoneColumn,
} from "@/lib/tasks/completion";
import { LAST_DONE_COLUMN_DELETE_ERROR, LAST_TODO_COLUMN_DELETE_ERROR } from "@/lib/tasks/column-delete-policy";
import { countEligibleHandoffBoards, shouldOfferBoardHandoff } from "@/lib/tasks/handoff-prompt";
import { API } from "@/lib/api-paths";
import { useUpdateUserPreferences, useUserPreferences } from "@/lib/hooks/useUserPreferences";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  MoreHorizontal,
  Pencil,
  Trash2,
  Copy,
  Plus,
  AlertTriangle,
  Repeat,
  GitBranch,
  Settings,
  Check,
} from "lucide-react";
import {
  applyBoardFilters,
  BOARD_DUE_FILTER_LABELS,
  type BoardDueFilter,
} from "@/lib/board-filters";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useQueryClient } from "@tanstack/react-query";
import type { TaskFormValues } from "@/lib/task-form-schema";
import type { TaskAddMode } from "@/lib/board-task-add-mode";
import { customerKeys, useCustomers } from "@/lib/hooks/useCustomers";
import {
  sortCustomersByName,
  toCustomerLite,
} from "@/lib/customer-lite";
import type { CustomerData } from "@/lib/validations";

export type { ColumnDTO, TaskDTO };

export default function BoardClient({
  boardName,
  columns,
  tasks,
  boardId,
  boardOrgId,
  boardWorkspaceId,
  readOnly = false,
  canManageWorkflow = false,
  restrictedToAssigned = false,
  taskAddMode = "inline_and_dialog",
  autoOpenSettingsTab,
  currentUserId,
  currentUserRole,
  delegatorInfo,
  workspaceName,
  boardOrgName,
}: {
  readonly boardName: string;
  readonly columns: ColumnDTO[];
  readonly tasks: TaskDTO[];
  readonly boardId: string;
  readonly boardOrgId: string;
  readonly boardWorkspaceId: string;
  readonly workspaceName?: string;
  readonly boardOrgName?: string;
  readonly currentUserId?: string;
  readonly currentUserRole?: OrgMembershipRole;
  readonly delegatorInfo?: {
    userId: string;
    displayName: string;
    orgName?: string;
    email?: string;
    phoneNumber?: string;
  } | null;
  readonly readOnly?: boolean;
  readonly canManageWorkflow?: boolean;
  /** When true, the server only returned tasks assigned to the current user. */
  readonly restrictedToAssigned?: boolean;
  readonly taskAddMode?: TaskAddMode;
  readonly autoOpenSettingsTab?: "task-creation" | "move-rules";
}) {
  const isCollaborator = currentUserRole === "collaborator";
  const canViewBoardCredentials =
    !readOnly && !isCollaborator && Boolean(boardOrgId) && canViewCredentials(currentUserRole);
  const canEditBoardCredentials =
    canViewBoardCredentials && canManageCredentials(currentUserRole);
  const [cols, setCols] = useState(columns);
  const [items, setItems] = useState(tasks);
  const [localBoardName, setLocalBoardName] = useState(boardName);
  const [localTaskAddMode, setLocalTaskAddMode] = useState<TaskAddMode>(isCollaborator ? "none" : taskAddMode);
  const effectiveTaskAddMode: TaskAddMode = isCollaborator ? "none" : localTaskAddMode;
  const [activeId, setActiveId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterAssignee, setFilterAssignee] = useState<string | null>(null);
  const [filterPriority, setFilterPriority] = useState<string | null>(null);
  const [filterCustomerId, setFilterCustomerId] = useState<string | null>(null);
  const [filterDue, setFilterDue] = useState<BoardDueFilter>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const boardScrollRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [columnSortKinds, setColumnSortKinds] = useState<Record<string, BoardSortKind>>({});
  const [cardDensity, setCardDensity] = useState<CardDensity>(CARD_DENSITY_DEFAULT);
  /** Task ids that flip the board default density for that card. */
  const [cardDensityOverrides, setCardDensityOverrides] = useState<Set<string>>(
    () => new Set()
  );
  const [members, setMembers] = useState<Member[]>([]);
  const queryClient = useQueryClient();
  const { data: customersFromApi = [] } = useCustomers({
    isActive: true,
    enabled: !readOnly,
  });
  const customerList = useMemo(
    () => sortCustomersByName(customersFromApi.map(toCustomerLite)),
    [customersFromApi]
  );
  const { data: collaboratorsFromApi = [] } = useCollaborators(boardOrgId, {
    enabled: !readOnly && !isCollaborator && Boolean(boardOrgId),
  });
  const [openCreate, setOpenCreate] = useState(false);
  const [createSheetColumnId, setCreateSheetColumnId] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<TaskDTO | null>(null);
  const [credentialsModal, setCredentialsModal] = useState<{
    customers: TaskCustomerDTO[];
    initialCustomerId: string;
    taskTitle?: string;
  } | null>(null);
  const pendingTaskIdRef = useRef<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [openAddColumn, setOpenAddColumn] = useState(false);
  const [addColumnName, setAddColumnName] = useState("");
  const [isAddingColumn, setIsAddingColumn] = useState(false);
  const [renamingColumnId, setRenamingColumnId] = useState<string | null>(null);
  const [renameColumnName, setRenameColumnName] = useState("");
  const [renameBoardOpen, setRenameBoardOpen] = useState(false);
  const [renameBoardName, setRenameBoardName] = useState("");
  const [renamingBoard, setRenamingBoard] = useState(false);
  const [deletingColumnId, setDeletingColumnId] = useState<string | null>(null);
  const [duplicateBoardOpen, setDuplicateBoardOpen] = useState(false);
  const [relocateTask, setRelocateTask] = useState<TaskDTO | null>(null);
  const [relocateBoards, setRelocateBoards] = useState<RelocateBoardOption[]>([]);
  const [relocateBoardsLoading, setRelocateBoardsLoading] = useState(false);
  const [relocateSubmitting, setRelocateSubmitting] = useState(false);
  const [skipHandoffChecked, setSkipHandoffChecked] = useState(false);
  const { data: userPreferences } = useUserPreferences({ enabled: !readOnly });
  const updateUserPreferences = useUpdateUserPreferences();
  const skipHandoffBoardIds = userPreferences?.board_handoff?.skipBoardIds ?? [];
  const [pendingScrollTaskId, setPendingScrollTaskId] = useState<string | null>(null);
  const [deleteColumnDialog, setDeleteColumnDialog] = useState<{
    columnId: string;
    columnName: string;
  } | null>(null);
  const sourceColumnIdRef = useRef<string | null>(null);
  const [sourceColumnId, setSourceColumnId] = useState<string | null>(null);
  const [overInvalidColumn, setOverInvalidColumn] = useState(false);
  const [workflowTransitions, setWorkflowTransitions] = useState<
    { fromColumnId: string; toColumnId: string }[]
  >([]);
  const [quickAddByColumn, setQuickAddByColumn] = useState<Record<string, string>>({});
  /** Column currently creating via quick-add (for per-column loading UI). */
  const [quickAddBusyColumnId, setQuickAddBusyColumnId] = useState<string | null>(null);
  const quickAddInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [persistingMoveTaskId, setPersistingMoveTaskId] = useState<string | null>(null);
  /** Sync lock so rapid drops cannot fire overlapping /api/tasks/move calls before React re-renders. */
  const moveFlushInFlightRef = useRef(false);
  const pendingMovesRef = useRef<
    Map<
      string,
      { toColumnId: string; newIndex: number; previousItems: TaskDTO[]; fromColumnId: string }
    >
  >(new Map());
  const [boardSettingsOpen, setBoardSettingsOpen] = useState(
    () => Boolean(autoOpenSettingsTab && !readOnly)
  );
  const [boardSettingsDefaultTab, setBoardSettingsDefaultTab] = useState<
    "task-creation" | "move-rules"
  >(() => (autoOpenSettingsTab && !readOnly ? autoOpenSettingsTab : "task-creation"));
  const boardSettingsUrlHandledRef = useRef(false);
  const [configurePrompt, setConfigurePrompt] = useState<{
    type: "board" | "column";
    newBoardId?: string;
  } | null>(null);
  const [createBoardOpen, setCreateBoardOpen] = useState(false);
  const [createBoardName, setCreateBoardName] = useState("My Board");
  const [creatingBoard, setCreatingBoard] = useState(false);

  const columnIdsKey = cols.map((c) => c.id).join(",");

  // Stored sorts/density live in localStorage, so they are read once hydrated (the server
  // renders the defaults) and again whenever the board or its column set changes.
  const hydrated = useHydrated();
  const storedSortsKey = hydrated ? `${boardId}|${columnIdsKey}` : null;
  const [loadedSortsKey, setLoadedSortsKey] = useState<string | null>(null);
  if (storedSortsKey !== null && loadedSortsKey !== storedSortsKey) {
    setLoadedSortsKey(storedSortsKey);
    setColumnSortKinds(parseStoredColumnSorts(boardId, cols.map((c) => c.id)));
  }

  const storedDensityBoardId = hydrated ? boardId : null;
  const [loadedDensityBoardId, setLoadedDensityBoardId] = useState<string | null>(null);
  if (storedDensityBoardId !== null && loadedDensityBoardId !== storedDensityBoardId) {
    setLoadedDensityBoardId(storedDensityBoardId);
    setCardDensity(parseStoredCardDensity(boardId));
    setCardDensityOverrides(new Set());
  }

  const isTaskExpanded = useCallback(
    (taskId: string) => isTaskCardExpanded(taskId, cardDensity, cardDensityOverrides),
    [cardDensity, cardDensityOverrides]
  );

  const toggleTaskExpanded = useCallback((taskId: string) => {
    setCardDensityOverrides((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }, []);

  const setBoardCardDensity = useCallback(
    (density: CardDensity) => {
      setCardDensity(density);
      writeStoredCardDensity(boardId, density);
      setCardDensityOverrides(new Set());
    },
    [boardId]
  );

  // Sync items when server data changes (e.g. after router.refresh() from create/delete)
  const [syncedTasks, setSyncedTasks] = useState(tasks);
  if (syncedTasks !== tasks) {
    setSyncedTasks(tasks);
    setItems(tasks);
  }

  const [syncedBoardName, setSyncedBoardName] = useState(boardName);
  if (syncedBoardName !== boardName) {
    setSyncedBoardName(boardName);
    setLocalBoardName(boardName);
  }

  const handleRenameBoard = useCallback(async () => {
    const name = renameBoardName.trim();
    if (!name) return;
    if (name === localBoardName) {
      setRenameBoardOpen(false);
      return;
    }
    try {
      setRenamingBoard(true);
      const res = await fetch(`/api/boards/${boardId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to rename board");
      setLocalBoardName(data.board?.name ?? name);
      setRenameBoardOpen(false);
      toast.success("Board renamed");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to rename board");
    } finally {
      setRenamingBoard(false);
    }
  }, [boardId, localBoardName, renameBoardName, router]);

  useEffect(() => {
    if (!pendingScrollTaskId) return;
    if (!items.some((t) => t.id === pendingScrollTaskId)) return;
    const id = pendingScrollTaskId;
    const frame = requestAnimationFrame(() => {
      document.querySelector(`[data-task-id="${id}"]`)?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
      setPendingScrollTaskId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [items, pendingScrollTaskId]);

  const [syncedColumns, setSyncedColumns] = useState(columns);
  if (syncedColumns !== columns) {
    setSyncedColumns(columns);
    setCols(columns);
  }

  // Open board settings when the URL asks for it (initial state covers the first render)
  const autoOpenSettingsKey =
    autoOpenSettingsTab && !readOnly ? `${boardId}|${autoOpenSettingsTab}` : null;
  const [prevAutoOpenSettingsKey, setPrevAutoOpenSettingsKey] = useState(autoOpenSettingsKey);
  if (prevAutoOpenSettingsKey !== autoOpenSettingsKey) {
    setPrevAutoOpenSettingsKey(autoOpenSettingsKey);
    if (autoOpenSettingsTab && !readOnly) {
      setBoardSettingsDefaultTab(autoOpenSettingsTab);
      setBoardSettingsOpen(true);
    }
  }

  useEffect(() => {
    if (!autoOpenSettingsTab || readOnly) {
      return;
    }
    if (boardSettingsUrlHandledRef.current) return;
    boardSettingsUrlHandledRef.current = true;
    router.replace(`/board/${boardId}`, { scroll: false });
  }, [boardId, autoOpenSettingsTab, readOnly, router]);

  useEffect(() => {
    if (readOnly) return;
    async function fetchMembers() {
      try {
        const res = await fetch(`/api/workspaces/${boardWorkspaceId}/members`);
        const data = await res.json();
        if (res.ok && data.ok && Array.isArray(data.members)) {
          setMembers(
            data.members.map((m: { userId: string; displayName: string; avatarUrl?: string | null }) => ({
              userId: m.userId,
              displayName: m.displayName,
              avatarUrl: m.avatarUrl ?? null,
            }))
          );
        }
      } catch {
        setMembers([]);
      }
    }
    fetchMembers();
  }, [boardWorkspaceId, readOnly]);

  const handleCustomerCreated = useCallback(
    (customer: CustomerData) => {
      queryClient.setQueryData<CustomerData[]>(
        customerKeys.list("current", { isActive: true }),
        (existing) => {
          const next = existing ? [...existing, customer] : [customer];
          return next.sort((a, b) =>
            a.customerName.localeCompare(b.customerName, undefined, { sensitivity: "base" })
          );
        }
      );
    },
    [queryClient]
  );

  useEffect(() => {
    if (readOnly) return;
    async function fetchWorkflow() {
      try {
        const res = await fetch(`/api/boards/${boardId}/workflow`);
        const data = await res.json();
        if (res.ok && data.ok && Array.isArray(data.workflow?.transitions)) {
          setWorkflowTransitions(data.workflow.transitions);
        }
      } catch {
        setWorkflowTransitions([]);
      }
    }
    fetchWorkflow();
  }, [boardId, readOnly]);

  const lastDoneColumnId = useMemo(() => {
    const done = cols.filter((c) => isDoneColumnKind(c.columnKind));
    return done.length === 1 ? done[0].id : null;
  }, [cols]);
  const lastTodoColumnId = useMemo(() => {
    const todo = cols.filter((c) => isBacklogColumnKind(c.columnKind));
    return todo.length === 1 ? todo[0].id : null;
  }, [cols]);

  const loadRelocateBoards = useCallback(async () => {
    setRelocateBoardsLoading(true);
    try {
      const list = await fetchWorkspaceBoards();
      setRelocateBoards(list);
      return list;
    } catch {
      setRelocateBoards([]);
      return [] as RelocateBoardOption[];
    } finally {
      setRelocateBoardsLoading(false);
    }
  }, []);

  const persistSkipHandoff = useCallback(() => {
    if (!skipHandoffChecked) return;
    const next = Array.from(new Set([...skipHandoffBoardIds, boardId]));
    updateUserPreferences.mutate({
      patch: { board_handoff: { skipBoardIds: next } },
      silent: true,
    });
  }, [boardId, skipHandoffBoardIds, skipHandoffChecked, updateUserPreferences]);

  const offerDoneHandoff = useCallback(
    async (task: TaskDTO, fromColumnId: string, toColumnId: string, persistSucceeded: boolean) => {
      const fromKind = cols.find((c) => c.id === fromColumnId)?.columnKind;
      const toKind = cols.find((c) => c.id === toColumnId)?.columnKind;
      const enteredDone =
        persistSucceeded &&
        !readOnly &&
        !isDoneColumnKind(fromKind) &&
        isDoneColumnKind(toKind);

      if (!enteredDone) return false;

      if (skipHandoffBoardIds.includes(boardId)) {
        toast.success("Marked as done.");
        return true;
      }

      let otherCount = 0;
      if (!readOnly) {
        const list = await loadRelocateBoards();
        otherCount = countEligibleHandoffBoards(list, boardId);
      }
      if (
        !shouldOfferBoardHandoff({
          persistSucceeded,
          readOnly,
          fromKind,
          toKind,
          otherEligibleBoardCount: otherCount,
          skipBoardIds: skipHandoffBoardIds,
          currentBoardId: boardId,
        })
      ) {
        toast.success("Marked as done.");
        return true;
      }
      toast.success("Marked as done.", {
        duration: 8000,
        cancel: { label: "Keep here", onClick: () => undefined },
        action: {
          label: "Move to another board",
          onClick: () => {
            setSkipHandoffChecked(false);
            setRelocateTask(task);
          },
        },
      });
      return true;
    },
    [boardId, cols, loadRelocateBoards, readOnly, skipHandoffBoardIds]
  );

  const runRelocate = useCallback(
    async (task: TaskDTO, targetBoardId: string, toColumnId?: string) => {
      setRelocateSubmitting(true);
      try {
        const res = await fetch(API.TASK_RELOCATE(task.id), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetBoardId, toColumnId }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Failed to move task");
        setItems((prev) => prev.filter((t) => t.id !== task.id));
        pendingTaskIdRef.current = null;
        setEditingTask(null);
        setRelocateTask(null);
        const targetName =
          relocateBoards.find((b) => b.id === targetBoardId)?.name ?? "the other board";
        toast.success(`Moved to ${targetName}`, {
          duration: 8000,
          description: (
            <Link href={`/board/${targetBoardId}?task=${task.id}`} className="underline">
              Open on {targetName}
            </Link>
          ),
          action: {
            label: "Undo",
            onClick: () => {
              const done = pickDefaultDoneColumn(
                cols.map((c) => ({
                  id: c.id,
                  columnKind: c.columnKind ?? "active",
                  position: c.position ?? 0,
                }))
              );
              const sourcePath = `/board/${boardId}`;
              void fetch(API.TASK_RELOCATE(task.id), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  targetBoardId: boardId,
                  toColumnId: done?.id,
                }),
              }).then(async (undoRes) => {
                const undoData = await undoRes.json().catch(() => ({}));
                if (!undoRes.ok || !undoData.ok) {
                  toast.error(undoData.error || "Failed to undo");
                  return;
                }
                toast.success("Restored to this board");
                if (window.location.pathname.startsWith(sourcePath)) {
                  router.refresh();
                } else {
                  router.push(`/board/${boardId}?task=${task.id}`);
                }
              });
            },
          },
        });
        router.refresh();
        return true;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Failed to move task");
        return false;
      } finally {
        setRelocateSubmitting(false);
      }
    },
    [boardId, cols, editingTask?.id, relocateBoards, router]
  );

  function canMoveTo(fromColumnId: string, toColumnId: string): boolean {
    return evaluateColumnTransition(fromColumnId, toColumnId, workflowTransitions)
      .allowed;
  }

  const executeEditTaskPatch = useCallback(
    async (
      task: TaskDTO,
      values: TaskFormValues,
      delegation?: { reason: string; attachments: DelegationUploadedFile[] },
      descriptionAttachments?: DelegationUploadedFile[]
    ) => {
      const originalEstimateMinutes = values.originalEstimate?.trim()
        ? parseDurationInputToMinutes(values.originalEstimate)
        : null;
      const remainingEstimateMinutes = values.remainingEstimate?.trim()
        ? parseDurationInputToMinutes(values.remainingEstimate)
        : null;

      // Board users are owner-org members or legacy collaborators. `task.isDelegated` only means the
      // task has delegations; the owner keeps full edit rights on it (S4).
      const isCollaboratorUser = currentUserRole === "collaborator";

      const validCustomerIds = (values.customerIds ?? []).filter((id) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
      );

      const body: Record<string, unknown> = {};
      if (isCollaboratorUser) {
        body.columnId = values.columnId;
        body.assigneeUserIds = values.assigneeUserIds ?? [];
      } else {
        body.title = values.title;
        body.description = values.description || null;
        body.columnId = values.columnId;
        body.priority = values.priority ?? "medium";
        body.assigneeUserIds = values.assigneeUserIds ?? [];
        body.customerIds = validCustomerIds;
        body.dueDate = values.dueDate || null;
        body.originalEstimateMinutes = originalEstimateMinutes;
        body.remainingEstimateMinutes = remainingEstimateMinutes;
      }

      if (delegation) {
        body.delegationReason = delegation.reason;
        body.delegationAttachments = delegation.attachments;
      }
      if (descriptionAttachments && descriptionAttachments.length > 0) {
        body.descriptionAttachments = descriptionAttachments;
      }
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update task");

      const assigneeIds = values.assigneeUserIds ?? [];
      const assignees = members
        .filter((m) => assigneeIds.includes(m.userId))
        .map((m) => ({
          userId: m.userId,
          displayName: m.displayName,
          avatarUrl: m.avatarUrl,
        }));
      const collabIds = values.collaboratorUserIds ?? [];
      const linkedCollaborators = collabIds.map((cid) => {
        const fromApi = collaboratorsFromApi.find((c) => c.userId === cid);
        if (fromApi) return fromApi;
        const fromExisting = (task.collaborators ?? []).find((c) => c.userId === cid);
        if (fromExisting) return fromExisting;
        return {
          userId: cid,
          displayName: "Collaborator",
          avatarUrl: null,
          email: null,
          phoneNumber: null,
          isPending: false,
        };
      });
      // Also include collaborators in the visual assignees list
      const assigneeUserIdSet = new Set(assignees.map((a) => a.userId));
      for (const c of linkedCollaborators) {
        if (!assigneeUserIdSet.has(c.userId)) {
          assignees.push({
            userId: c.userId,
            displayName: c.displayName ?? "",
            avatarUrl: c.avatarUrl ?? null,
          });
          assigneeUserIdSet.add(c.userId);
        }
      }
      const linkedCustomers = customerList.filter((c) =>
        validCustomerIds.includes(c.id)
      );
      // Fields not sent above (legacy collaborators send only status and assignees) keep their values.
      const patched = {
        title: isCollaboratorUser ? task.title : values.title,
        description: isCollaboratorUser ? task.description : (values.description || null),
        columnId: values.columnId,
        priority: (isCollaboratorUser ? task.priority : (values.priority ?? "medium")) as TaskDTO["priority"],
        assignees,
        collaborators: linkedCollaborators.map((c) => ({
          userId: c.userId,
          displayName: c.displayName,
          email: c.email,
          avatarUrl: c.avatarUrl ?? null,
          phoneNumber: c.phoneNumber ?? null,
          isPending: "isPending" in c ? Boolean(c.isPending) : false,
        })),
        customers: isCollaboratorUser ? task.customers : linkedCustomers.map((c) => ({
          id: c.id,
          customerName: c.customerName,
          phoneNumber: c.phoneNumber,
        })),
        dueDate: isCollaboratorUser ? task.dueDate : (values.dueDate || null),
        originalEstimateMinutes: isCollaboratorUser ? task.originalEstimateMinutes : originalEstimateMinutes,
        remainingEstimateMinutes: isCollaboratorUser ? task.remainingEstimateMinutes : remainingEstimateMinutes,
      };
      const stillAssignedToSelf =
        !restrictedToAssigned ||
        !currentUserId ||
        assigneeIds.includes(currentUserId) ||
        collabIds.includes(currentUserId) ||
        currentUserRole === "collaborator" ||
        (task.collaborators ?? []).some((c) => c.userId === currentUserId) ||
        (task.assignees ?? []).some((a) => a.userId === currentUserId);

      if (!stillAssignedToSelf) {
        setItems((prev) => prev.filter((t) => t.id !== task.id));
        setEditingTask(null);
        const params = new URLSearchParams(searchParams.toString());
        params.delete("task");
        params.delete("tab");
        const qs = params.toString();
        router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
        toast.message("This task is no longer assigned to you.");
        return false;
      }

      setItems((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, ...patched } : t))
      );
      setEditingTask((cur) =>
        cur?.id === task.id ? { ...cur, ...patched } : cur
      );
      return true;
    },
    [
      boardId,
      members,
      customerList,
      collaboratorsFromApi,
      restrictedToAssigned,
      currentUserId,
      searchParams,
      pathname,
      router,
    ]
  );

  const handleTaskTimeSummaryChange = useCallback((taskId: string, summary: TaskTimeSummary) => {
    setItems((prev) =>
      prev.map((task) =>
        task.id === taskId
          ? {
              ...task,
              originalEstimateMinutes: summary.originalEstimateMinutes,
              remainingEstimateMinutes: summary.remainingEstimateMinutes,
              loggedMinutes: summary.loggedMinutes,
              worklogCount: summary.worklogCount,
            }
          : task
      )
    );
    setEditingTask((current) =>
      current?.id === taskId
        ? {
            ...current,
            originalEstimateMinutes: summary.originalEstimateMinutes,
            remainingEstimateMinutes: summary.remainingEstimateMinutes,
            loggedMinutes: summary.loggedMinutes,
            worklogCount: summary.worklogCount,
          }
        : current
    );
  }, []);

  const submitQuickAdd = useCallback(
    async (columnId: string, titleRaw: string) => {
      const title = titleRaw.trim();
      if (!title) return;
      setQuickAddBusyColumnId(columnId);
      try {
        const res = await fetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            boardId,
            ...(boardOrgId ? { orgId: boardOrgId } : {}),
            workspaceId: boardWorkspaceId,
            columnId,
            title,
            description: null,
            priority: "medium",
            assigneeUserIds:
              restrictedToAssigned && currentUserId ? [currentUserId] : [],
            customerIds: [],
            dueDate: null,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Failed to create task");
        const raw = data.task as {
          id: string;
          title: string;
          description?: string | null;
          columnId: string;
          position?: number;
          priority?: string;
          assigneeUserIds?: string[];
          dueDate?: string | null;
          recurrenceType?: string | null;
          recurrenceConfig?: Record<string, unknown> | null;
          recurrenceTemplateId?: string | null;
          originalEstimateMinutes?: number | null;
          remainingEstimateMinutes?: number | null;
        };
        const assigneeIds = raw.assigneeUserIds ?? (
          restrictedToAssigned && currentUserId ? [currentUserId] : []
        );
        const assignees = members
          .filter((m) => assigneeIds.includes(m.userId))
          .map((m) => ({
            userId: m.userId,
            displayName: m.displayName,
            avatarUrl: m.avatarUrl,
          }));
        const task: TaskDTO = {
          ...raw,
          priority: (raw.priority as TaskDTO["priority"]) ?? "medium",
          customers: [],
          assignees,
          originalEstimateMinutes: raw.originalEstimateMinutes ?? null,
          remainingEstimateMinutes: raw.remainingEstimateMinutes ?? null,
          loggedMinutes: 0,
          worklogCount: 0,
          recurrenceType: raw.recurrenceType ?? null,
          recurrenceConfig: raw.recurrenceConfig ?? null,
          recurrenceTemplateId: raw.recurrenceTemplateId ?? null,
        };
        setItems((prev) => [...prev, task]);
        toast.success("Task created");
        setQuickAddByColumn((prev) => ({ ...prev, [columnId]: "" }));
        router.refresh();
        requestAnimationFrame(() => {
          quickAddInputRefs.current[columnId]?.focus();
        });
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : "Error creating task");
      } finally {
        setQuickAddBusyColumnId(null);
      }
    },
    [
      boardId,
      boardOrgId,
      boardWorkspaceId,
      members,
      router,
      restrictedToAssigned,
      currentUserId,
    ]
  );

  const displayItems = useMemo(() => {
    if (!isCollaborator) return items;
    const delegatorCustomer = [
      {
        id: "delegator-org",
        customerName: boardOrgName || workspaceName || "Customer",
      },
    ];
    return items.map((t) => ({
      ...t,
      customers: delegatorCustomer,
    }));
  }, [items, isCollaborator, boardOrgName, workspaceName]);

  const filteredItems = useMemo(
    () =>
      applyBoardFilters(displayItems, {
        searchQuery,
        assignee: filterAssignee,
        priority: filterPriority,
        customerId: filterCustomerId,
        due: filterDue,
      }),
    [displayItems, searchQuery, filterAssignee, filterPriority, filterCustomerId, filterDue]
  );

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filterAssignee) n += 1;
    if (filterPriority) n += 1;
    if (filterCustomerId) n += 1;
    if (filterDue) n += 1;
    return n;
  }, [filterAssignee, filterPriority, filterCustomerId, filterDue]);

  const filterChips = useMemo((): BoardFilterChip[] => {
    const chips: BoardFilterChip[] = [];
    if (filterAssignee === "__unassigned__") {
      chips.push({
        id: "assignee",
        label: "Assignee: Unassigned",
        onRemove: () => setFilterAssignee(null),
      });
    } else if (filterAssignee) {
      const name = members.find((m) => m.userId === filterAssignee)?.displayName ?? "Unknown";
      chips.push({
        id: "assignee",
        label: `Assignee: ${name}`,
        onRemove: () => setFilterAssignee(null),
      });
    }
    if (filterPriority) {
      chips.push({
        id: "priority",
        label: `Priority: ${filterPriority.charAt(0).toUpperCase()}${filterPriority.slice(1)}`,
        onRemove: () => setFilterPriority(null),
      });
    }
    if (filterCustomerId) {
      const name =
        customerList.find((c) => c.id === filterCustomerId)?.customerName ?? "Customer";
      chips.push({
        id: "customer",
        label: `Customer: ${name}`,
        onRemove: () => setFilterCustomerId(null),
      });
    }
    if (filterDue) {
      chips.push({
        id: "due",
        label: BOARD_DUE_FILTER_LABELS[filterDue],
        onRemove: () => setFilterDue(null),
      });
    }
    return chips;
  }, [filterAssignee, filterPriority, filterCustomerId, filterDue, members, customerList]);

  const clearAllFilters = useCallback(() => {
    setSearchQuery("");
    setFilterAssignee(null);
    setFilterPriority(null);
    setFilterCustomerId(null);
    setFilterDue(null);
  }, []);

  const boardViewFiltered =
    searchQuery.trim().length > 0 || activeFilterCount > 0;
  const boardIsEmpty = items.length === 0;

  const setTaskQueryParam = useCallback(
    (
      taskId: string | null,
      tab?: TaskSheetTab | null,
      view?: "full" | null
    ) => {
      const params = new URLSearchParams(searchParams.toString());
      if (taskId) params.set("task", taskId);
      else {
        params.delete("task");
        params.delete("tab");
        params.delete("view");
      }
      if (taskId && tab) params.set("tab", tab);
      else if (taskId && tab === null) params.delete("tab");
      if (taskId && view === "full") params.set("view", "full");
      else if (taskId && view === null) params.delete("view");
      const q = params.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const openTaskSheet = useCallback(
    (task: TaskDTO, tab?: TaskSheetTab) => {
      pendingTaskIdRef.current = task.id;
      setEditingTask(task);
      setTaskQueryParam(task.id, tab ?? null, null);
    },
    [setTaskQueryParam]
  );

  const closeTaskSheet = useCallback(() => {
    pendingTaskIdRef.current = null;
    setEditingTask(null);
    setTaskQueryParam(null);
  }, [setTaskQueryParam]);

  const handleStatusChange = useCallback(
    async (task: TaskDTO, columnId: string) => {
      const fromColumnId = task.columnId;
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ columnId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update status");

      const nextColumnId = (data.columnId as string | undefined) ?? columnId;
      const toKind = cols.find((c) => c.id === nextColumnId)?.columnKind;
      const completedAt = isDoneColumnKind(toKind)
        ? (task.completedAt ?? new Date().toISOString())
        : null;
      const columnName = cols.find((c) => c.id === nextColumnId)?.name ?? "status";

      setItems((prev) =>
        prev.map((t) =>
          t.id === task.id ? { ...t, columnId: nextColumnId, completedAt } : t
        )
      );
      setEditingTask((cur) =>
        cur?.id === task.id ? { ...cur, columnId: nextColumnId, completedAt } : cur
      );
      const enteredDone =
        !isDoneColumnKind(cols.find((c) => c.id === fromColumnId)?.columnKind) &&
        isDoneColumnKind(toKind);
      if (enteredDone) {
        void offerDoneHandoff(task, fromColumnId, nextColumnId, true);
      } else {
        toast.success(`Moved to ${columnName}`);
      }
    },
    [cols, offerDoneHandoff]
  );

  const taskIdFromUrl = searchParams.get("task");
  const rawTaskTabFromUrl = searchParams.get("tab");
  const messageIdFromUrl = searchParams.get("message");
  const taskFullWindow = isTaskFullWindowView(searchParams.get("view"));
  const taskSheetNavigation = resolveTaskSheetNavigation(rawTaskTabFromUrl);
  const taskTabFromUrl = taskSheetNavigation.tab;
  const [focusCommentsOnOpen, setFocusCommentsOnOpen] = useState(false);

  const wantsCommentsFocus =
    rawTaskTabFromUrl === "comments" || rawTaskTabFromUrl === "conversation";

  // Latch focus intent before normalizing ?tab=comments|conversation → overview.
  const focusLatchKey = `${taskIdFromUrl ?? ""}|${rawTaskTabFromUrl ?? ""}`;
  const [prevFocusLatchKey, setPrevFocusLatchKey] = useState<string | null>(null);
  if (prevFocusLatchKey !== focusLatchKey) {
    setPrevFocusLatchKey(focusLatchKey);
    if (!taskIdFromUrl) setFocusCommentsOnOpen(false);
    else if (wantsCommentsFocus) setFocusCommentsOnOpen(true);
  }

  useEffect(() => {
    if (taskIdFromUrl && wantsCommentsFocus) {
      setTaskQueryParam(taskIdFromUrl, "overview");
    }
  }, [taskIdFromUrl, wantsCommentsFocus, setTaskQueryParam]);

  const handleCommentCountChange = useCallback((taskId: string, count: number) => {
    setItems((prev) =>
      prev.map((task) =>
        task.id === taskId && (task.conversationMessageCount ?? 0) !== count
          ? { ...task, conversationMessageCount: count }
          : task
      )
    );
    setEditingTask((current) =>
      current?.id === taskId && (current.conversationMessageCount ?? 0) !== count
        ? { ...current, conversationMessageCount: count }
        : current
    );
  }, []);

  const handleTaskTabChange = useCallback(
    (tab: TaskSheetTab) => {
      if (editingTask) setTaskQueryParam(editingTask.id, tab);
    },
    [editingTask, setTaskQueryParam]
  );

  const handleTaskFullWindowChange = useCallback(
    (full: boolean) => {
      if (editingTask) setTaskQueryParam(editingTask.id, undefined, full ? "full" : null);
    },
    [editingTask, setTaskQueryParam]
  );

  const deepLinkToastShownRef = useRef<string | null>(null);
  useEffect(() => {
    if (!taskIdFromUrl) return;
    if (pendingTaskIdRef.current && pendingTaskIdRef.current !== taskIdFromUrl) {
      return;
    }
    const task = items.find((t) => t.id === taskIdFromUrl);
    if (task) {
      pendingTaskIdRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- deep-link sync with the router URL, gated on pendingTaskIdRef (written by handlers), so it cannot run during render
      setEditingTask((cur) => (cur?.id === task.id ? cur : task));
      return;
    }
    // Task not in the loaded set (e.g. restricted user linked to someone else's task).
    if (
      restrictedToAssigned &&
      deepLinkToastShownRef.current !== taskIdFromUrl
    ) {
      deepLinkToastShownRef.current = taskIdFromUrl;
      toast.message("Task not available or not assigned to you");
      const params = new URLSearchParams(searchParams.toString());
      params.delete("task");
      params.delete("tab");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
  }, [taskIdFromUrl, items, restrictedToAssigned, pathname, router, searchParams]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing =
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable;
      if (typing) return;
      if (e.key === "/" && !readOnly) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === "n" && !readOnly && !isCollaborator && effectiveTaskAddMode !== "none" && !editingTask && !openCreate) {
        e.preventDefault();
        setCreateSheetColumnId(null);
        setOpenCreate(true);
      }
      if (e.key === "Escape" && editingTask) {
        closeTaskSheet();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [readOnly, localTaskAddMode, editingTask, openCreate, closeTaskSheet]);

  const grouped = useMemo(() => {
    const map: Record<string, TaskDTO[]> = {};
    for (const c of cols) map[c.id] = [];
    for (const t of filteredItems) {
      if (!map[t.columnId]) map[t.columnId] = [];
      map[t.columnId].push(t);
    }
    for (const key of Object.keys(map)) {
      const kind = columnSortKinds[key] ?? BOARD_SORT_DEFAULT;
      map[key].sort((a, b) => compareTasksForBoardSort(a, b, kind));
    }
    return map;
  }, [cols, filteredItems, columnSortKinds]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: readOnly ? 999999 : 5 } }),
    useSensor(TouchSensor, {
      activationConstraint: readOnly
        ? { delay: 100000, tolerance: 0 }
        : { delay: 220, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: readOnly
        ? { start: [], cancel: ["Escape"], end: [] }
        : undefined,
    })
  );

  async function persistMove(
    taskId: string,
    toColumnId: string,
    newIndex: number,
    previousItems: TaskDTO[],
    fromColumnId: string
  ): Promise<boolean> {
    pendingMovesRef.current.set(taskId, { toColumnId, newIndex, previousItems, fromColumnId });
    setPersistingMoveTaskId(taskId);

    if (moveFlushInFlightRef.current) {
      return true;
    }

    moveFlushInFlightRef.current = true;
    let allOk = true;
    try {
      while (pendingMovesRef.current.size > 0) {
        const batch = [...pendingMovesRef.current.entries()];
        pendingMovesRef.current.clear();

        for (const [id, move] of batch) {
          setPersistingMoveTaskId(id);
          try {
            const res = await fetch("/api/tasks/move", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                boardId,
                taskId: id,
                toColumnId: move.toColumnId,
                newIndex: move.newIndex,
              }),
            });
            if (!res.ok) {
              const data = await res.json().catch(() => ({}));
              allOk = false;
              if (res.status === 400) {
                setItems(move.previousItems);
                toast.error(data.error ?? "Workflow does not allow this move");
              } else {
                setItems(move.previousItems);
                toast.error(data.error ?? "Failed to save move");
              }
              continue;
            }
            if (move.fromColumnId !== move.toColumnId) {
              const movedTask = move.previousItems.find((t) => t.id === id);
              const toKind = cols.find((c) => c.id === move.toColumnId)?.columnKind;
              const fromKind = cols.find((c) => c.id === move.fromColumnId)?.columnKind;
              const enteredDone = !isDoneColumnKind(fromKind) && isDoneColumnKind(toKind);
              if (movedTask) {
                setItems((prev) =>
                  prev.map((t) =>
                    t.id === id
                      ? {
                          ...t,
                          completedAt: isDoneColumnKind(toKind)
                            ? (t.completedAt ?? new Date().toISOString())
                            : null,
                        }
                      : t
                  )
                );
              }
              if (enteredDone && movedTask) {
                void offerDoneHandoff(movedTask, move.fromColumnId, move.toColumnId, true);
              } else {
                toast.success("Task moved", { duration: 2000 });
              }
            }
          } catch {
            allOk = false;
            setItems(move.previousItems);
            toast.error("Failed to save move");
          }
        }
      }
      return allOk;
    } finally {
      moveFlushInFlightRef.current = false;
      setPersistingMoveTaskId(null);
    }
  }

  async function handleCreateBoard() {
    const name = createBoardName.trim();
    if (!name || creatingBoard) return;
    setCreatingBoard(true);
    try {
      const res = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to create board");
      setCreateBoardOpen(false);
      setCreateBoardName("My Board");
      setConfigurePrompt({ type: "board", newBoardId: data.board.id });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error creating board");
    } finally {
      setCreatingBoard(false);
    }
  }

  async function handleAddColumn() {
    const name = addColumnName.trim();
    if (!name || isAddingColumn) return;
    setIsAddingColumn(true);
    try {
      const res = await fetch(`/api/boards/${boardId}/columns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to add column");
      setCols((prev) => [...prev, data.column].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)));
      setOpenAddColumn(false);
      setAddColumnName("");
      if (canManageWorkflow) {
        setConfigurePrompt({ type: "column" });
      } else {
        toast.success("Column added");
      }
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add column");
    } finally {
      setIsAddingColumn(false);
    }
  }

  function openDeleteColumnDialog(columnId: string, columnName: string) {
    setDeleteColumnDialog({ columnId, columnName });
  }

  async function handleDeleteColumn() {
    const { columnId, columnName } = deleteColumnDialog ?? {};
    if (!columnId || !columnName || deletingColumnId) return;
    setDeletingColumnId(columnId);
    try {
      const res = await fetch(`/api/boards/${boardId}/columns/${columnId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to delete");
      const targetColId =
        (data.rehomeColumnId as string | undefined) ??
        cols.find((col) => col.id !== columnId)?.id;
      const rehomeKind = cols.find((c) => c.id === targetColId)?.columnKind;
      const deletedKind = cols.find((c) => c.id === columnId)?.columnKind;
      if (targetColId) {
        setItems((prev) =>
          prev.map((t) => {
            if (t.columnId !== columnId) return t;
            const completedAt = isDoneColumnKind(rehomeKind)
              ? (t.completedAt ?? new Date().toISOString())
              : isDoneColumnKind(deletedKind)
                ? null
                : t.completedAt;
            return { ...t, columnId: targetColId, completedAt };
          })
        );
      }
      setCols((prev) => prev.filter((col) => col.id !== columnId));
      toast.success("Column deleted");
      setDeleteColumnDialog(null);
      router.refresh();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to delete column");
    } finally {
      setDeletingColumnId(null);
    }
  }

  function findContainerId(id: string): string | null {
    if (cols.some((c) => c.id === id)) return id;
    const task = items.find((t) => t.id === id);
    return task ? task.columnId : null;
  }

  function onDragOver(event: DragOverEvent) {
    const { active, over } = event;

    // Update overInvalidColumn and overInvalidInfo for DragOverlay + full-width banner
    if (over && sourceColumnIdRef.current) {
      const activeContainer = sourceColumnIdRef.current ?? findContainerId(String(active.id));
      const overContainer = findContainerId(String(over.id));
      if (activeContainer && overContainer && activeContainer !== overContainer) {
        setOverInvalidColumn(!canMoveTo(activeContainer, overContainer));
      } else {
        setOverInvalidColumn(false);
      }
    } else {
      setOverInvalidColumn(false);
    }

    if (!over) return;

    const activeContainer = findContainerId(String(active.id));
    const overContainer = findContainerId(String(over.id));
    if (!activeContainer || !overContainer || activeContainer === overContainer) return;

    if (!canMoveTo(activeContainer, overContainer)) return;

    setItems((prev) => {
      const activeItems = prev.filter((t) => t.columnId === activeContainer);
      const overItems = prev.filter((t) => t.columnId === overContainer);
      const activeIndex = activeItems.findIndex((t) => t.id === active.id);
      const overIndex = overItems.findIndex((t) => t.id === over.id);
      const insertIndex = overIndex >= 0 ? overIndex : overItems.length;

      return prev.map((t) => {
        if (t.id !== active.id) return t;
        return { ...t, columnId: overContainer, position: insertIndex };
      });
    });
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveId(null);
    setSourceColumnId(null);
    setOverInvalidColumn(false);
    const sourceColId = sourceColumnIdRef.current;
    sourceColumnIdRef.current = null;
    if (!over) return;

    let fromColumnId = findContainerId(String(active.id));
    const toColumnId = findContainerId(String(over.id));
    // onDragOver mutates state before onDragEnd, so findContainerId(active.id) returns the NEW column.
    // Use source column from drag start to detect cross-column moves.
    if (sourceColId && sourceColId !== toColumnId) {
      fromColumnId = sourceColId;
    }
    if (!fromColumnId || !toColumnId) return;

    if (fromColumnId === toColumnId) {
      const list = grouped[fromColumnId] ?? [];
      const oldIndex = list.findIndex((t) => t.id === active.id);
      const overIndex = list.findIndex((t) => t.id === over.id);
      const insertIndex = overIndex >= 0 ? overIndex : list.length;
      if (oldIndex < 0 || oldIndex === insertIndex) return;

      const newOrder = arrayMove(list, oldIndex, insertIndex);
      const newItems = items.map((t) => (t.columnId === fromColumnId ? newOrder.find((x) => x.id === t.id) ?? t : t));
      newOrder.forEach((t, i) => {
        const idx = newItems.findIndex((z) => z.id === t.id);
        if (idx >= 0) newItems[idx] = { ...newItems[idx], position: i };
      });
      setItems(newItems);
      void persistMove(String(active.id), toColumnId, insertIndex, items, fromColumnId);
    } else {
      if (!canMoveTo(fromColumnId, toColumnId)) {
        toast.error("This column isn't allowed for the current workflow stage.");
        return;
      }

      const fromKind = cols.find((c) => c.id === fromColumnId)?.columnKind;
      const toKind = cols.find((c) => c.id === toColumnId)?.columnKind;
      const moved = items.find((t) => t.id === active.id);
      if (!moved) return;
      const nextCompleted = completedAtForTransition(fromKind, toKind, moved.completedAt);
      const completedAtIso = nextCompleted ? nextCompleted.toISOString() : null;

      const targetList = grouped[toColumnId] ?? [];
      const overIndex = targetList.findIndex((t) => t.id === over.id);
      const insertIndex = overIndex >= 0 ? overIndex : targetList.length;

      const newItems = items.map((t) =>
        t.id === active.id ? { ...t, columnId: toColumnId, completedAt: completedAtIso } : t
      );
      const after = (grouped[toColumnId] ?? []).slice();
      after.splice(insertIndex, 0, { ...moved, columnId: toColumnId, completedAt: completedAtIso });
      after.forEach((t, i) => {
        const idx = newItems.findIndex((z) => z.id === t.id);
        if (idx >= 0) newItems[idx] = { ...newItems[idx], position: i, columnId: toColumnId };
      });
      setItems(newItems);
      void persistMove(String(active.id), toColumnId, insertIndex, items, fromColumnId);
    }
  }

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col bg-background">
      <BoardToolbar
        boardId={boardId}
        boardName={localBoardName}
        readOnly={readOnly}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        searchInputRef={searchInputRef}
        filterAssignee={filterAssignee}
        onFilterAssigneeChange={setFilterAssignee}
        filterPriority={filterPriority}
        onFilterPriorityChange={setFilterPriority}
        filterCustomerId={filterCustomerId}
        onFilterCustomerIdChange={setFilterCustomerId}
        filterDue={filterDue}
        onFilterDueChange={setFilterDue}
        members={members}
        customers={customerList}
        filterChips={filterChips}
        activeFilterCount={activeFilterCount}
        filteredCount={filteredItems.length}
        totalCount={items.length}
        onClearAllFilters={clearAllFilters}
        showAssigneeFilter={!restrictedToAssigned}
        canManageWorkflow={canManageWorkflow}
        onOpenBoardSettings={() => {
          setBoardSettingsDefaultTab("task-creation");
          setBoardSettingsOpen(true);
        }}
        onRenameBoard={() => {
          setRenameBoardName(localBoardName);
          setRenameBoardOpen(true);
        }}
        onDuplicateBoard={() => setDuplicateBoardOpen(true)}
        onAddTask={() => {
          setCreateSheetColumnId(null);
          setOpenCreate(true);
        }}
        onAddColumn={() => {
          setOpenAddColumn(true);
          setAddColumnName("");
        }}
        showAddTask={!readOnly && !isCollaborator && effectiveTaskAddMode !== "none"}
        showDevRecurring={process.env.NODE_ENV === "development" && !readOnly && !isCollaborator}
        onRunDevRecurring={async () => {
          try {
            const res = await fetch("/api/cron/recurring-tasks?test=1");
            const data = await res.json();
            if (res.ok && data.ok) {
              toast.success(`Created ${data.created ?? 0} recurring instance(s)`);
              router.refresh();
            } else {
              toast.error(data.error ?? "Failed");
            }
          } catch {
            toast.error("Failed to run recurring tasks");
          }
        }}
        showKeyboardHints={!readOnly && !isCollaborator}
        cardDensity={cardDensity}
        onCardDensityChange={setBoardCardDensity}
        showPortalsMenu={canViewBoardCredentials}
        canManagePortals={canEditBoardCredentials}
      />

      {/* Columns */}
      <DndContext
        // A stable id keeps dnd-kit's aria-describedby the same on server and client (no hydration mismatch).
        id={`board-dnd-${boardId}`}
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={(e) => {
          document.body.dataset.boardDragging = "1";

          const src = findContainerId(String(e.active.id));
          setActiveId(String(e.active.id));
          sourceColumnIdRef.current = src;
          setSourceColumnId(src);
        }}
        onDragOver={onDragOver}
        onDragEnd={(e) => {
          delete document.body.dataset.boardDragging;
          onDragEnd(e);
        }}
        onDragCancel={() => {
          delete document.body.dataset.boardDragging;
          setActiveId(null);
          setSourceColumnId(null);
          setOverInvalidColumn(false);
          sourceColumnIdRef.current = null;
        }}
      >
        <div
          ref={boardScrollRef}
          className="relative flex min-h-0 flex-1 flex-row flex-nowrap items-stretch gap-4 overflow-x-auto overflow-y-hidden overscroll-x-contain p-4 pt-4 sm:gap-5 sm:p-6 sm:pt-4 [scrollbar-gutter:stable]"
        >
          {filteredItems.length === 0 && items.length > 0 ? (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6">
              <div className="pointer-events-auto max-w-md rounded-lg border bg-background/95 p-6 text-center shadow-lg backdrop-blur-sm">
                <p className="text-sm font-medium">No tasks match your filters</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Try adjusting search or filter criteria.
                </p>
                <Button variant="outline" size="sm" className="mt-4" onClick={clearAllFilters}>
                  Clear filters
                </Button>
              </div>
            </div>
          ) : null}
          {cols.map((c, index) => {
            const list = grouped[c.id] ?? [];
            if (boardViewFiltered && list.length === 0) {
              return null;
            }
            const columnSort = columnSortKinds[c.id] ?? BOARD_SORT_DEFAULT;

            return (
              <BoardColumn
                key={c.id}
                tourAnchor={index === 0}
                boardIsEmpty={boardIsEmpty}
                restrictedToAssigned={restrictedToAssigned}
                isPrimaryColumn={index === 0}
                onCreateFirstTask={
                  !readOnly && !isCollaborator && effectiveTaskAddMode !== "none"
                    ? () => {
                        setCreateSheetColumnId(cols[0]?.id ?? null);
                        setOpenCreate(true);
                      }
                    : undefined
                }
                column={c}
                tasks={list}
                columnSort={columnSort}
                readOnly={readOnly}
                localTaskAddMode={effectiveTaskAddMode}
                isDeleting={deletingColumnId === c.id}
                deletingColumnId={deletingColumnId}
                quickAddValue={quickAddByColumn[c.id] ?? ""}
                quickAddBusy={quickAddBusyColumnId === c.id}
                activeId={activeId}
                sourceColumnId={sourceColumnId}
                sourceColumnName={
                  sourceColumnId ? cols.find((col) => col.id === sourceColumnId)?.name : undefined
                }
                canMoveTo={canMoveTo}
                persistingMoveTaskId={persistingMoveTaskId}
                onOpenTask={openTaskSheet}
                onOpenCustomerCredentials={
                  canViewBoardCredentials
                    ? (customers, initialCustomerId, taskTitle) =>
                        setCredentialsModal({ customers, initialCustomerId, taskTitle })
                    : undefined
                }
                isTaskExpanded={isTaskExpanded}
                onToggleTaskExpanded={toggleTaskExpanded}
                onSortChange={(k) => {
                  setColumnSortKinds((prev) => {
                    const next = { ...prev, [c.id]: k };
                    writeStoredColumnSorts(boardId, next);
                    return next;
                  });
                }}
                onRename={() => {
                  setRenamingColumnId(c.id);
                  setRenameColumnName(c.name);
                }}
                onDelete={() => openDeleteColumnDialog(c.id, c.name)}
                deleteDisabled={
                  cols.length <= 1 ||
                  (lastDoneColumnId !== null && c.id === lastDoneColumnId) ||
                  (lastTodoColumnId !== null && c.id === lastTodoColumnId)
                }
                deleteDisabledReason={
                  cols.length <= 1
                    ? "Cannot delete the last column. Add another column first."
                    : lastDoneColumnId === c.id
                      ? LAST_DONE_COLUMN_DELETE_ERROR
                      : lastTodoColumnId === c.id
                        ? LAST_TODO_COLUMN_DELETE_ERROR
                        : undefined
                }
                onQuickAddChange={(value) =>
                  setQuickAddByColumn((prev) => ({ ...prev, [c.id]: value }))
                }
                onQuickAddSubmit={() => void submitQuickAdd(c.id, quickAddByColumn[c.id] ?? "")}
                onOpenFullForm={() => {
                  setCreateSheetColumnId(c.id);
                  setOpenCreate(true);
                }}
                quickAddInputRef={(el) => {
                  quickAddInputRefs.current[c.id] = el;
                }}
              />
            );
          })}

          {/* Create column card */}
          {!readOnly && (
            <button
              type="button"
              onClick={() => setOpenAddColumn(true)}
              className="flex h-auto min-h-[120px] w-72 min-w-72 shrink-0 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border p-6 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-dashed border-border">
                <Plus className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium">Create column</span>
            </button>
          )}
        </div>

        <BoardDragOverlay
          title={activeId ? (items.find((t) => t.id === activeId)?.title ?? "") : null}
          invalid={overInvalidColumn}
        />
      </DndContext>

      {!readOnly && !isCollaborator && (
        <TaskFormSheet
          mode="create"
          open={openCreate}
          onOpenChange={(v) => {
            setOpenCreate(v);
            if (!v) setCreateSheetColumnId(null);
          }}
          boardId={boardId}
          boardOrgId={boardOrgId}
          boardWorkspaceId={boardWorkspaceId}
          workspaceName={workspaceName}
          boardOrgName={boardOrgName}
          columns={cols}
          members={members}
          customerList={customerList}
          collaboratorList={collaboratorsFromApi}
          currentUserRole={currentUserRole}
          delegatorInfo={delegatorInfo}
          canCreateCustomer={Boolean(boardOrgId)}
          onCustomerCreated={handleCustomerCreated}
          submitting={submitting}
          setSubmitting={setSubmitting}
          initialColumnId={createSheetColumnId ?? cols[0]?.id}
          currentUserId={currentUserId}
          restrictedToAssigned={restrictedToAssigned}
          onTaskCreated={(task) => {
            setOpenCreate(false);
            setCreateSheetColumnId(null);
            const assignedToSelf =
              !restrictedToAssigned ||
              !currentUserId ||
              (task.assignees ?? []).some((a) => a.userId === currentUserId) ||
              (task.collaborators ?? []).some((c) => c.userId === currentUserId);
            if (assignedToSelf) {
              setItems((prev) => [...prev, task]);
              openTaskSheet(task);
            } else {
              toast.message(
                "Task created, but you won't see it because it isn't assigned to you."
              );
            }
          }}
          onAfterMutate={() => router.refresh()}
        />
      )}

      {editingTask && (
        <TaskFormSheet
          key={editingTask.id}
          mode="edit"
          open={true}
          onOpenChange={(v) => {
            if (!v) closeTaskSheet();
          }}
          task={editingTask}
          readOnly={readOnly}
          boardId={boardId}
          boardOrgId={boardOrgId}
          boardWorkspaceId={boardWorkspaceId}
          workspaceName={workspaceName}
          boardOrgName={boardOrgName}
          boardName={localBoardName}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          delegatorInfo={delegatorInfo}
          restrictedToAssigned={restrictedToAssigned}
          columns={cols}
          members={members}
          customerList={customerList}
          collaboratorList={collaboratorsFromApi}
          canCreateCustomer={Boolean(boardOrgId)}
          onCustomerCreated={handleCustomerCreated}
          submitting={submitting}
          setSubmitting={setSubmitting}
          executeEditTaskPatch={executeEditTaskPatch}
          onStatusChange={handleStatusChange}
          onTaskDeleted={(id) => setItems((prev) => prev.filter((t) => t.id !== id))}
          onAfterMutate={() => router.refresh()}
          onTaskCloned={(newTaskId) => {
            pendingTaskIdRef.current = newTaskId;
            setPendingScrollTaskId(newTaskId);
            setTaskQueryParam(newTaskId, null, "full");
          }}
          onTaskTimeSummaryChange={handleTaskTimeSummaryChange}
          initialTab={taskTabFromUrl}
          fullWindow={taskFullWindow}
          onFullWindowChange={handleTaskFullWindowChange}
          focusCommentsOnOpen={focusCommentsOnOpen}
          onFocusCommentsConsumed={() => setFocusCommentsOnOpen(false)}
          onTaskTabChange={handleTaskTabChange}
          canManageWorkspace={canManageWorkflow}
          canAccessFileExplorer={FILE_EXPLORER_ENABLED_PUBLIC && !restrictedToAssigned && Boolean(boardOrgId)}
          onCommentCountChange={handleCommentCountChange}
          focusMessageId={messageIdFromUrl}
          workflowTransitions={workflowTransitions}
          onMoveToBoard={() => {
            setSkipHandoffChecked(false);
            void loadRelocateBoards();
            setRelocateTask(editingTask);
          }}
        />
      )}

      {canViewBoardCredentials && (
        <CustomerCredentialsDialog
          open={Boolean(credentialsModal)}
          onOpenChange={(next) => {
            if (!next) setCredentialsModal(null);
          }}
          orgId={boardOrgId}
          workspaceId={boardWorkspaceId}
          customers={credentialsModal?.customers ?? []}
          initialCustomerId={credentialsModal?.initialCustomerId ?? null}
          taskTitle={credentialsModal?.taskTitle ?? null}
          canEdit={canEditBoardCredentials}
        />
      )}

      {/* Add Column Dialog */}
      <Dialog open={openAddColumn} onOpenChange={(v) => { setOpenAddColumn(v); if (!v) setAddColumnName(""); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add column</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Column name</label>
              <Input
                value={addColumnName}
                onChange={(e) => setAddColumnName(e.target.value)}
                placeholder="e.g. Review"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddColumn();
                  }
                }}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpenAddColumn(false)} disabled={isAddingColumn}>Cancel</Button>
              <Button
                onClick={handleAddColumn}
                loading={isAddingColumn}
                loadingText="Adding..."
                disabled={!addColumnName.trim() || isAddingColumn}
              >
                Add
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Rename Board Dialog */}
      <Dialog
        open={renameBoardOpen}
        onOpenChange={(v) => {
          if (!v && !renamingBoard) setRenameBoardOpen(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename board</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="rename-board-name" className="text-sm font-medium">
                Board name
              </label>
              <Input
                id="rename-board-name"
                value={renameBoardName}
                onChange={(e) => setRenameBoardName(e.target.value)}
                placeholder="Board name"
                maxLength={100}
                autoFocus
                disabled={renamingBoard}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && renameBoardName.trim() && !renamingBoard) {
                    e.preventDefault();
                    void handleRenameBoard();
                  }
                }}
              />
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setRenameBoardOpen(false)}
                disabled={renamingBoard}
              >
                Cancel
              </Button>
              <Button
                onClick={() => void handleRenameBoard()}
                loading={renamingBoard}
                loadingText="Saving..."
                disabled={!renameBoardName.trim() || renamingBoard}
              >
                Save
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Rename Column Dialog */}
      <Dialog open={!!renamingColumnId} onOpenChange={(v) => { if (!v) setRenamingColumnId(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename column</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Column name</label>
              <Input
                value={renameColumnName}
                onChange={(e) => setRenameColumnName(e.target.value)}
                placeholder="Column name"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && renamingColumnId) {
                    e.preventDefault();
                    if (renameColumnName.trim()) {
                      (async () => {
                        try {
                          const res = await fetch(`/api/boards/${boardId}/columns/${renamingColumnId}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ name: renameColumnName.trim() }),
                          });
                          const data = await res.json();
                          if (!res.ok || !data.ok) throw new Error(data.error || "Failed to rename");
                          setCols((prev) => prev.map((col) => (col.id === renamingColumnId ? { ...col, name: data.column.name } : col)));
                          setRenamingColumnId(null);
                          toast.success("Column renamed");
                          router.refresh();
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Failed to rename");
                        }
                      })();
                    }
                  }
                }}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRenamingColumnId(null)}>Cancel</Button>
              <Button
                onClick={async () => {
                  if (!renamingColumnId || !renameColumnName.trim()) return;
                  try {
                    const res = await fetch(`/api/boards/${boardId}/columns/${renamingColumnId}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ name: renameColumnName.trim() }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.ok) throw new Error(data.error || "Failed to rename");
                    setCols((prev) => prev.map((col) => (col.id === renamingColumnId ? { ...col, name: data.column.name } : col)));
                    setRenamingColumnId(null);
                    toast.success("Column renamed");
                    router.refresh();
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Failed to rename");
                  }
                }}
                disabled={!renameColumnName.trim()}
              >
                Save
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Column Confirmation Dialog */}
      <Dialog
        open={!!deleteColumnDialog}
        onOpenChange={(v) => { if (!v) setDeleteColumnDialog(null); }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10">
                <AlertTriangle className="h-5 w-5 text-destructive" />
              </div>
              <DialogTitle>Delete column</DialogTitle>
            </div>
            <DialogDescription className="pt-2">
              Are you sure you want to delete &quot;{deleteColumnDialog?.columnName}&quot;? Tasks in this column will
              be moved to another column.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setDeleteColumnDialog(null)}
              disabled={!!deletingColumnId}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteColumn}
              loading={!!deletingColumnId}
              loadingText="Deleting..."
              disabled={!!deletingColumnId}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!readOnly && (
        <RelocateCompletedTaskDialog
          open={relocateTask !== null}
          onOpenChange={(next) => {
            if (!next) {
              persistSkipHandoff();
              setRelocateTask(null);
            }
          }}
          taskTitle={relocateTask?.title ?? "This task"}
          currentBoardId={boardId}
          boards={relocateBoards}
          boardsLoading={relocateBoardsLoading}
          submitting={relocateSubmitting}
          skipFuture={skipHandoffChecked}
          onSkipFutureChange={setSkipHandoffChecked}
          onStay={() => {
            persistSkipHandoff();
            setRelocateTask(null);
          }}
          onMove={(targetBoardId, toColumnId) => {
            persistSkipHandoff();
            if (relocateTask) void runRelocate(relocateTask, targetBoardId, toColumnId);
          }}
        />
      )}

      {!readOnly && (
        <DuplicateBoardDialog
          open={duplicateBoardOpen}
          onOpenChange={setDuplicateBoardOpen}
          boardId={boardId}
          boardName={localBoardName}
          taskCount={items.length}
        />
      )}

      {canManageWorkflow ? (
        <BoardSettingsSheet
          open={boardSettingsOpen}
          onOpenChange={setBoardSettingsOpen}
          boardId={boardId}
          boardName={localBoardName}
          initialTaskAddMode={localTaskAddMode}
          defaultTab={boardSettingsDefaultTab}
          onDuplicateBoard={() => setDuplicateBoardOpen(true)}
          onClose={() => router.refresh()}
          onBoardNameChange={(name) => {
            setLocalBoardName(name);
            router.refresh();
          }}
          onBoardDeleted={(redirectBoardId) => {
            router.push(redirectBoardId ? `/board/${redirectBoardId}` : "/board");
          }}
          onSave={(result: BoardSettingsSaveResult) => {
            setLocalTaskAddMode(result.taskAddMode);
            setCols((prev) =>
              prev.map((c) =>
                result.columnQuickAdd[c.id] !== undefined
                  ? { ...c, quickAddEnabled: result.columnQuickAdd[c.id] }
                  : c
              )
            );
          }}
        />
      ) : null}

      {/* Configure Prompt Dialog — shown after creating a board or column */}
      <Dialog
        open={!!configurePrompt}
        onOpenChange={(open) => {
          if (!open) {
            if (configurePrompt?.type === "board" && configurePrompt.newBoardId) {
              router.push(`/board/${configurePrompt.newBoardId}`);
            }
            setConfigurePrompt(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {configurePrompt?.type === "board" ? "Board created!" : "Column added!"}
            </DialogTitle>
            <DialogDescription>
              Would you like to configure settings for this board?
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Button
              variant="outline"
              className="justify-start"
              onClick={() => {
                const targetBoardId = configurePrompt?.newBoardId ?? boardId;
                setConfigurePrompt(null);
                if (configurePrompt?.type === "board") {
                  router.push(`/board/${targetBoardId}?settings=task-creation`);
                } else {
                  setBoardSettingsDefaultTab("task-creation");
                  setBoardSettingsOpen(true);
                }
              }}
            >
              <Settings className="mr-2 h-4 w-4" />
              Board Settings
              <span className="ml-auto text-xs text-muted-foreground">
                Task creation mode, quick-add columns
              </span>
            </Button>
            <Button
              variant="outline"
              className="justify-start"
              onClick={() => {
                const targetBoardId = configurePrompt?.newBoardId ?? boardId;
                setConfigurePrompt(null);
                if (configurePrompt?.type === "board") {
                  router.push(`/board/${targetBoardId}?settings=move-rules`);
                } else {
                  setBoardSettingsDefaultTab("move-rules");
                  setBoardSettingsOpen(true);
                }
              }}
            >
              <GitBranch className="mr-2 h-4 w-4" />
              Workflow Settings
              <span className="ml-auto text-xs text-muted-foreground">
                Column transition rules
              </span>
            </Button>
          </div>
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => {
                if (configurePrompt?.type === "board" && configurePrompt.newBoardId) {
                  router.push(`/board/${configurePrompt.newBoardId}`);
                }
                setConfigurePrompt(null);
              }}
            >
              Skip for now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Board Dialog */}
      <Dialog open={createBoardOpen} onOpenChange={setCreateBoardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create a new board</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <label htmlFor="new-board-name" className="text-sm font-medium">
              Board name
            </label>
            <Input
              id="new-board-name"
              value={createBoardName}
              onChange={(e) => setCreateBoardName(e.target.value)}
              placeholder="e.g. Sprint Board"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter" && !creatingBoard && createBoardName.trim()) {
                  e.preventDefault();
                  void handleCreateBoard();
                }
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateBoardOpen(false)} disabled={creatingBoard}>
              Cancel
            </Button>
            <Button
              onClick={() => void handleCreateBoard()}
              disabled={creatingBoard || !createBoardName.trim()}
              loading={creatingBoard}
              loadingText="Creating..."
            >
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

