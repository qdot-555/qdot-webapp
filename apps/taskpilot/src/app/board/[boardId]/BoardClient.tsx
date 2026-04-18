"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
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
import BoardSwitcher from "@/components/board/BoardSwitcher";
import { DuplicateBoardDialog } from "@/components/board/DuplicateBoardDialog";
import { DuplicateColumnDialog } from "@/components/board/DuplicateColumnDialog";
import { TaskCard } from "@/components/board/TaskCard";
import { DroppableColumn } from "@/components/board/DroppableColumn";
import type { DelegationUploadedFile } from "@/components/board/DelegateTaskConfirmDialog";
import { TaskFormSheet } from "@/components/board/TaskFormSheet";
import type { ColumnDTO, TaskDTO, Member, TaskTimeSummary } from "@/components/board/board-types";
import {
  BOARD_SORT_DEFAULT,
  BOARD_SORT_KINDS,
  BOARD_SORT_LABELS,
  compareTasksForBoardSort,
  parseStoredColumnSorts,
  writeStoredColumnSorts,
  type BoardSortKind,
} from "@/lib/board-task-sort";
import { parseDurationInputToMinutes } from "@/lib/worklog/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Search,
  MoreHorizontal,
  Pencil,
  Trash2,
  Copy,
  Plus,
  Settings,
  Ban,
  AlertTriangle,
  Repeat,
  GitBranch,
  ArrowUpDown,
  GripVertical,
  Check,
} from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import type { TaskFormValues } from "@/lib/task-form-schema";
import type { TaskAddMode } from "@/lib/board-task-add-mode";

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
  taskAddMode = "inline_and_dialog",
  autoOpenSettingsTab,
}: {
  readonly boardName: string;
  readonly columns: ColumnDTO[];
  readonly tasks: TaskDTO[];
  readonly boardId: string;
  readonly boardOrgId: string;
  readonly boardWorkspaceId: string;
  readonly readOnly?: boolean;
  readonly canManageWorkflow?: boolean;
  readonly taskAddMode?: TaskAddMode;
  readonly autoOpenSettingsTab?: "task-creation" | "move-rules";
}) {
  const [cols, setCols] = useState(columns);
  const [items, setItems] = useState(tasks);
  const [localTaskAddMode, setLocalTaskAddMode] = useState(taskAddMode);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterAssignee, setFilterAssignee] = useState<string | null>(null);
  const [filterPriority, setFilterPriority] = useState<string | null>(null);
  const [columnSortKinds, setColumnSortKinds] = useState<Record<string, BoardSortKind>>({});
  const [members, setMembers] = useState<Member[]>([]);
  const [customerList, setCustomerList] = useState<{ id: string; customerName: string; email: string }[]>([]);
  const router = useRouter();
  const [openCreate, setOpenCreate] = useState(false);
  const [createSheetColumnId, setCreateSheetColumnId] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<TaskDTO | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [openAddColumn, setOpenAddColumn] = useState(false);
  const [addColumnName, setAddColumnName] = useState("");
  const [isAddingColumn, setIsAddingColumn] = useState(false);
  const [renamingColumnId, setRenamingColumnId] = useState<string | null>(null);
  const [renameColumnName, setRenameColumnName] = useState("");
  const [deletingColumnId, setDeletingColumnId] = useState<string | null>(null);
  const [duplicateBoardOpen, setDuplicateBoardOpen] = useState(false);
  const [duplicateColumnRequest, setDuplicateColumnRequest] = useState<{
    columnId: string;
    columnName: string;
    taskCount: number;
  } | null>(null);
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
  /** Last column used for full-form create (session + header default). */
  const [sessionCreateColumnId, setSessionCreateColumnId] = useState<string | null>(null);
  const quickAddInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [persistingMoveTaskId, setPersistingMoveTaskId] = useState<string | null>(null);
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

  const persistCreateColumnSession = useCallback(
    (columnId: string) => {
      setSessionCreateColumnId(columnId);
      try {
        sessionStorage.setItem(`taskpilot:createTaskColumn:${boardId}`, columnId);
      } catch {
        /* ignore */
      }
    },
    [boardId]
  );

  useEffect(() => {
    try {
      const v = sessionStorage.getItem(`taskpilot:createTaskColumn:${boardId}`);
      if (!v) return;
      const ids = columnIdsKey ? columnIdsKey.split(",") : [];
      if (ids.includes(v)) {
        setSessionCreateColumnId(v);
      }
    } catch {
      /* ignore */
    }
  }, [boardId, columnIdsKey]);

  useEffect(() => {
    if (sessionCreateColumnId && !cols.some((c) => c.id === sessionCreateColumnId)) {
      setSessionCreateColumnId(null);
    }
  }, [cols, sessionCreateColumnId]);

  useLayoutEffect(() => {
    setColumnSortKinds(parseStoredColumnSorts(boardId, cols.map((c) => c.id)));
  }, [boardId, columnIdsKey]);

  // Sync items when server data changes (e.g. after router.refresh() from create/delete)
  const taskIdsKey = tasks.map((t) => t.id).join(",");
  useEffect(() => {
    setItems(tasks);
  }, [taskIdsKey, tasks]);

  useEffect(() => {
    if (!pendingScrollTaskId) return;
    if (!items.some((t) => t.id === pendingScrollTaskId)) return;
    const id = pendingScrollTaskId;
    requestAnimationFrame(() => {
      document.querySelector(`[data-task-id="${id}"]`)?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
    });
    setPendingScrollTaskId(null);
  }, [items, pendingScrollTaskId]);

  const columnsSyncKey = columns.map((c) => `${c.id}:${c.quickAddEnabled ?? ""}:${c.name}`).join(",");
  useEffect(() => {
    setCols(columns);
  }, [columnsSyncKey, columns]);

  useEffect(() => {
    if (!autoOpenSettingsTab || readOnly) {
      return;
    }
    setBoardSettingsDefaultTab(autoOpenSettingsTab);
    setBoardSettingsOpen(true);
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

  useEffect(() => {
    if (readOnly) return;
    async function fetchCustomers() {
      try {
        const res = await fetch("/api/customers?isActive=true");
        const data = await res.json();
        if (res.ok && data.ok && Array.isArray(data.customers)) {
          setCustomerList(
            data.customers.map((c: { id: string; customerName: string; email: string }) => ({
              id: c.id,
              customerName: c.customerName,
              email: c.email,
            }))
          );
        } else {
          setCustomerList([]);
        }
      } catch {
        setCustomerList([]);
      }
    }
    fetchCustomers();
  }, [readOnly]);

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

  function canMoveTo(fromColumnId: string, toColumnId: string): boolean {
    if (fromColumnId === toColumnId) return true;
    if (workflowTransitions.length === 0) return true;
    return workflowTransitions.some(
      (t) => t.fromColumnId === fromColumnId && t.toColumnId === toColumnId
    );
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

      const body: Record<string, unknown> = {
        title: values.title,
        description: values.description || null,
        columnId: values.columnId,
        boardId,
        priority: values.priority ?? "medium",
        assigneeUserId: values.assigneeUserId ?? null,
        customerId: values.customerId ?? null,
        dueDate: values.dueDate || null,
        originalEstimateMinutes,
        remainingEstimateMinutes,
      };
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

      const assignee = values.assigneeUserId ? members.find((m) => m.userId === values.assigneeUserId) : null;
      setItems((prev) =>
        prev.map((t) =>
          t.id === task.id
            ? {
                ...t,
                title: values.title,
                description: values.description || null,
                columnId: values.columnId,
                priority: (values.priority ?? "medium") as TaskDTO["priority"],
                assigneeUserId: values.assigneeUserId ?? null,
                customerId: values.customerId ?? null,
                dueDate: values.dueDate || null,
                originalEstimateMinutes,
                remainingEstimateMinutes,
                assigneeDisplayName: assignee?.displayName ?? null,
                assigneeAvatarUrl: assignee?.avatarUrl ?? null,
              }
            : t
        )
      );
    },
    [boardId, members]
  );

  const handleUnassignAssignee = useCallback(
    async (task: TaskDTO) => {
      try {
        setSubmitting(true);
        const res = await fetch(`/api/tasks/${task.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ boardId, assigneeUserId: null }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update assignee");
        setItems((prev) =>
          prev.map((x) =>
            x.id === task.id
              ? { ...x, assigneeUserId: null, assigneeDisplayName: null, assigneeAvatarUrl: null }
              : x
          )
        );
        setEditingTask((cur) =>
          cur?.id === task.id
            ? { ...cur, assigneeUserId: null, assigneeDisplayName: null, assigneeAvatarUrl: null }
            : cur
        );
        toast.success("Assignee removed");
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : "Failed to remove assignee");
        throw e;
      } finally {
        setSubmitting(false);
      }
    },
    [boardId]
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
            orgId: boardOrgId,
            workspaceId: boardWorkspaceId,
            columnId,
            title,
            description: null,
            priority: "medium",
            assigneeUserId: null,
            customerId: null,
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
          assigneeUserId?: string | null;
          customerId?: string | null;
          dueDate?: string | null;
          recurrenceType?: string | null;
          recurrenceConfig?: Record<string, unknown> | null;
          recurrenceTemplateId?: string | null;
          originalEstimateMinutes?: number | null;
          remainingEstimateMinutes?: number | null;
        };
        const assignee = raw.assigneeUserId ? members.find((m) => m.userId === raw.assigneeUserId) : null;
        const task: TaskDTO = {
          ...raw,
          priority: (raw.priority as TaskDTO["priority"]) ?? "medium",
          customerId: raw.customerId ?? null,
          assigneeDisplayName: assignee?.displayName ?? null,
          assigneeAvatarUrl: assignee?.avatarUrl ?? null,
          originalEstimateMinutes: raw.originalEstimateMinutes ?? null,
          remainingEstimateMinutes: raw.remainingEstimateMinutes ?? null,
          loggedMinutes: 0,
          worklogCount: 0,
          recurrenceType: raw.recurrenceType ?? null,
          recurrenceConfig: raw.recurrenceConfig ?? null,
          recurrenceTemplateId: raw.recurrenceTemplateId ?? null,
        };
        setItems((prev) => [...prev, task]);
        persistCreateColumnSession(columnId);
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
    [boardId, boardOrgId, boardWorkspaceId, members, persistCreateColumnSession, router]
  );

  const filteredItems = useMemo(() => {
    let result = items;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.description?.toLowerCase().includes(q) ?? false)
      );
    }

    if (filterAssignee) {
      if (filterAssignee === "__unassigned__") {
        result = result.filter((t) => !t.assigneeUserId);
      } else {
        result = result.filter((t) => t.assigneeUserId === filterAssignee);
      }
    }

    if (filterPriority) {
      result = result.filter((t) => (t.priority ?? "medium") === filterPriority);
    }

    return result;
  }, [items, searchQuery, filterAssignee, filterPriority]);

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
    useSensor(PointerSensor, { activationConstraint: { distance: readOnly ? 999999 : 5 } }),
    useSensor(TouchSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  async function persistMove(
    taskId: string,
    toColumnId: string,
    newIndex: number,
    previousItems: TaskDTO[],
    fromColumnId: string
  ): Promise<boolean> {
    setPersistingMoveTaskId(taskId);
    try {
      const res = await fetch("/api/tasks/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardId, taskId, toColumnId, newIndex }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 400) {
          setItems(previousItems);
          toast.error(data.error ?? "Workflow does not allow this move");
        }
        return false;
      }
      if (fromColumnId !== toColumnId) {
        toast.success("Task moved", { duration: 2000 });
      }
      return true;
    } catch (e) {
      setItems(previousItems);
      toast.error("Failed to save move");
      return false;
    } finally {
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
      const targetColId = cols.find((col) => col.id !== columnId)?.id;
      if (targetColId) {
        setItems((prev) => prev.map((t) => (t.columnId === columnId ? { ...t, columnId: targetColId } : t)));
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

      const targetList = grouped[toColumnId] ?? [];
      const overIndex = targetList.findIndex((t) => t.id === over.id);
      const insertIndex = overIndex >= 0 ? overIndex : targetList.length;

      const newItems = items.map((t) => (t.id === active.id ? { ...t, columnId: toColumnId } : t));
      const after = (grouped[toColumnId] ?? []).slice();
      const moved = items.find((t) => t.id === active.id);
      if (!moved) return;
      after.splice(insertIndex, 0, { ...moved, columnId: toColumnId });
      after.forEach((t, i) => {
        const idx = newItems.findIndex((z) => z.id === t.id);
        if (idx >= 0) newItems[idx] = { ...newItems[idx], position: i, columnId: toColumnId };
      });
      setItems(newItems);
      void persistMove(String(active.id), toColumnId, insertIndex, items, fromColumnId);
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)] bg-muted/30">
      {/* Header */}
      <div className="flex flex-col gap-3 p-4 sm:p-6 pb-2 bg-background border-b">
        <div className="flex items-center justify-between gap-4">
          {readOnly ? (
            <Link href="/portal" className="text-xl font-bold hover:underline flex items-center gap-2">
              <span className="text-muted-foreground">←</span>
              {boardName}
            </Link>
          ) : (
            <BoardSwitcher
              currentBoardId={boardId}
              currentBoardName={boardName}
              onDuplicateBoard={() => setDuplicateBoardOpen(true)}
              className="text-xl font-bold"
            />
          )}
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search tasks..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 w-40 sm:w-48 pl-8 text-sm"
              />
            </div>
            <Select value={filterAssignee ?? "all"} onValueChange={(v) => setFilterAssignee(v === "all" ? null : v)}>
              <SelectTrigger className="h-9 w-32 sm:w-36">
                <SelectValue placeholder="Assignee" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All assignees</SelectItem>
                <SelectItem value="__unassigned__">Unassigned</SelectItem>
                {members.map((m) => (
                  <SelectItem key={m.userId} value={m.userId}>{m.displayName}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterPriority ?? "all"} onValueChange={(v) => setFilterPriority(v === "all" ? null : v)}>
              <SelectTrigger className="h-9 w-28 sm:w-32">
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All priorities</SelectItem>
                <SelectItem value="low">Low</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="urgent">Urgent</SelectItem>
              </SelectContent>
            </Select>
            {!readOnly && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    type="button"
                    onClick={() => setDuplicateBoardOpen(true)}
                    aria-label="Duplicate board"
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Duplicate board</TooltipContent>
              </Tooltip>
            )}
            {canManageWorkflow && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    type="button"
                    onClick={() => {
                      setBoardSettingsDefaultTab("task-creation");
                      setBoardSettingsOpen(true);
                    }}
                    aria-label="Board settings"
                  >
                    <Settings className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Board settings</TooltipContent>
              </Tooltip>
            )}
            {!readOnly && localTaskAddMode !== "none" && (
              <>
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => {
                    setCreateSheetColumnId(null);
                    setOpenCreate(true);
                  }}
                  className="shadow-sm hover:shadow-md transition-shadow shrink-0"
                >
                  <svg className="w-4 h-4 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                  </svg>
                  Add task
                </Button>
                {process.env.NODE_ENV === "development" && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={async () => {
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
                    title="Local dev only: trigger recurring task generation (runs automatically in production)"
                  >
                    <Repeat className="h-4 w-4 mr-1.5" />
                    Run recurring
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-3 text-xs items-center">
          {cols.map((c, index) => {
            const accentColors = ['bg-slate-500', 'bg-blue-500', 'bg-emerald-500'];
            return (
              <span key={c.id} className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span className={`w-2 h-2 rounded-full ${accentColors[index % accentColors.length]}`} />
                {c.name}
                <Badge variant="secondary" className="h-4 text-[10px] px-1.5">
                  {grouped[c.id]?.length ?? 0}
                </Badge>
              </span>
            );
          })}
          {!readOnly && (
            <>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => { setOpenAddColumn(true); setAddColumnName(""); }}
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add column
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Columns */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={(e) => {
          const src = findContainerId(String(e.active.id));
          setActiveId(String(e.active.id));
          sourceColumnIdRef.current = src;
          setSourceColumnId(src);
        }}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setActiveId(null);
          setSourceColumnId(null);
          setOverInvalidColumn(false);
          sourceColumnIdRef.current = null;
        }}
      >
        <div className="flex min-h-0 flex-1 flex-row flex-nowrap items-stretch gap-4 overflow-x-auto overflow-y-hidden overscroll-x-contain p-4 pt-4 sm:gap-5 sm:p-6 sm:pt-4 [scrollbar-gutter:stable]">
          {cols.map((c, index) => {
            const list = grouped[c.id] ?? [];
            const columnColors = [
              { bg: "bg-slate-50 dark:bg-slate-900/50", border: "border-slate-200 dark:border-slate-800", accent: "bg-slate-500" },
              { bg: "bg-blue-50 dark:bg-blue-950/30", border: "border-blue-200 dark:border-blue-900", accent: "bg-blue-500" },
              { bg: "bg-emerald-50 dark:bg-emerald-950/30", border: "border-emerald-200 dark:border-emerald-900", accent: "bg-emerald-500" },
              { bg: "bg-amber-50 dark:bg-amber-950/30", border: "border-amber-200 dark:border-amber-900", accent: "bg-amber-500" },
              { bg: "bg-violet-50 dark:bg-violet-950/30", border: "border-violet-200 dark:border-violet-900", accent: "bg-violet-500" },
              { bg: "bg-rose-50 dark:bg-rose-950/30", border: "border-rose-200 dark:border-rose-900", accent: "bg-rose-500" },
            ];
            const colorScheme = columnColors[index % columnColors.length];

            const isDeleting = deletingColumnId === c.id;

            return (
              <div
                key={c.id}
                className={`
                  relative flex h-full min-h-0 w-72 min-w-72 shrink-0 flex-col rounded-xl border-2
                  ${colorScheme.bg} ${colorScheme.border}
                  transition-colors duration-200
                `}
              >
                {isDeleting && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-xl bg-background/80 backdrop-blur-sm">
                    <LoadingSpinner size="lg" />
                    <span className="text-sm font-medium text-muted-foreground">Deleting column...</span>
                  </div>
                )}
                {/* Column Header */}
                <div className="p-3 pb-2 flex-shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`w-2 h-2 rounded-full shrink-0 ${colorScheme.accent}`} />
                      <h3 className="font-semibold text-sm tracking-tight truncate">{c.name}</h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Badge
                        variant="secondary"
                        className="h-5 min-w-[20px] justify-center text-xs font-medium"
                      >
                        {list.length}
                      </Badge>
                      {!readOnly && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              disabled={isDeleting}
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => { setRenamingColumnId(c.id); setRenameColumnName(c.name); }}>
                              <Pencil className="h-4 w-4" />
                              Rename
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={deletingColumnId !== null}
                              onClick={() =>
                                setDuplicateColumnRequest({
                                  columnId: c.id,
                                  columnName: c.name,
                                  taskCount: list.length,
                                })
                              }
                            >
                              <Copy className="h-4 w-4" />
                              Duplicate column
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              disabled={deletingColumnId !== null}
                              onClick={() => openDeleteColumnDialog(c.id, c.name)}
                            >
                              {deletingColumnId === c.id ? (
                                <>
                                  <LoadingSpinner size="sm" />
                                  Deleting...
                                </>
                              ) : (
                                <>
                                  <Trash2 className="h-4 w-4" />
                                  Delete
                                </>
                              )}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  </div>
                  <div className="relative mt-2 min-w-0">
                    <ArrowUpDown className="pointer-events-none absolute left-2 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Select
                      value={columnSortKinds[c.id] ?? BOARD_SORT_DEFAULT}
                      onValueChange={(v) => {
                        if (!(BOARD_SORT_KINDS as readonly string[]).includes(v)) return;
                        const k = v as BoardSortKind;
                        setColumnSortKinds((prev) => {
                          const next = { ...prev, [c.id]: k };
                          writeStoredColumnSorts(boardId, next);
                          return next;
                        });
                      }}
                    >
                      <SelectTrigger
                        className="h-8 w-full min-w-0 pl-7 text-xs"
                        aria-label={`Sort order for column ${c.name}`}
                        title={
                          (columnSortKinds[c.id] ?? BOARD_SORT_DEFAULT) === "manual"
                            ? "This column saves its own sort on this device. Drag cards to reorder within this column."
                            : "This column saves its own sort on this device. Drag reorder is off until you choose Manual order for this column."
                        }
                      >
                        <SelectValue placeholder="Sort" />
                      </SelectTrigger>
                      <SelectContent position="popper" className="max-h-[min(24rem,70vh)]">
                        {BOARD_SORT_KINDS.map((k) => (
                          <SelectItem key={k} value={k} className="text-xs">
                            {BOARD_SORT_LABELS[k]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Tasks Container */}
                <DroppableColumn
                  id={c.id}
                  isDropDisabled={
                    !readOnly &&
                    !!activeId &&
                    !!sourceColumnId &&
                    !canMoveTo(sourceColumnId, c.id)
                  }
                  sourceColumnName={
                    sourceColumnId ? cols.find((col) => col.id === sourceColumnId)?.name : undefined
                  }
                  targetColumnName={c.name}
                  footerClassName={`${colorScheme.bg} supports-[backdrop-filter]:backdrop-blur-sm`}
                  footer={
                    !readOnly &&
                    localTaskAddMode !== "none" &&
                    c.quickAddEnabled !== false ? (
                      <div
                        className={`flex gap-1.5 items-center min-w-0 ${
                          localTaskAddMode === "dialog_only" ? "justify-end" : ""
                        }`}
                      >
                        {localTaskAddMode === "inline_and_dialog" ? (
                          <div className="flex min-w-0 flex-1 items-center gap-1.5">
                            <Input
                              ref={(el) => {
                                quickAddInputRefs.current[c.id] = el;
                              }}
                              placeholder="Task title — Enter or Add"
                              value={quickAddByColumn[c.id] ?? ""}
                              disabled={quickAddBusyColumnId === c.id}
                              onChange={(e) =>
                                setQuickAddByColumn((prev) => ({ ...prev, [c.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void submitQuickAdd(c.id, (e.currentTarget as HTMLInputElement).value);
                                }
                                if (e.key === "Escape") {
                                  setQuickAddByColumn((prev) => ({ ...prev, [c.id]: "" }));
                                }
                              }}
                              className="h-8 min-w-0 flex-1 text-sm"
                              aria-label={`Add task to ${c.name}`}
                            />
                            {quickAddBusyColumnId === c.id ? (
                              <LoadingSpinner size="sm" className="shrink-0" />
                            ) : null}
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-8 w-8 shrink-0"
                              title="Add task"
                              aria-label={`Add task with title to ${c.name}`}
                              disabled={quickAddBusyColumnId === c.id}
                              onClick={() =>
                                void submitQuickAdd(c.id, quickAddByColumn[c.id] ?? "")
                              }
                            >
                              <Check className="h-4 w-4" />
                            </Button>
                          </div>
                        ) : null}
                        <Button
                          type="button"
                          variant={localTaskAddMode === "dialog_only" ? "outline" : "ghost"}
                          size="sm"
                          className={`h-8 shrink-0 gap-1.5 text-muted-foreground hover:text-primary ${
                            localTaskAddMode === "dialog_only" ? "px-2.5" : "w-8 px-0"
                          }`}
                          title="Open full task form"
                          aria-label={`Open full task form for ${c.name}`}
                          onClick={() => {
                            persistCreateColumnSession(c.id);
                            setCreateSheetColumnId(c.id);
                            setOpenCreate(true);
                          }}
                        >
                          <Plus className="h-4 w-4 shrink-0" />
                          <span
                            className={
                              localTaskAddMode === "dialog_only"
                                ? "text-xs font-medium"
                                : "sr-only sm:not-sr-only sm:text-xs sm:font-medium"
                            }
                          >
                            {localTaskAddMode === "dialog_only" ? "Add task" : "Full form"}
                          </span>
                        </Button>
                      </div>
                    ) : undefined
                  }
                >
                  <SortableContext items={list.map((t) => t.id)}>
                    {list.length === 0 ? (
                      <div className="rounded-lg border-2 border-dashed border-muted-foreground/20 p-4 text-center">
                        <p className="text-xs text-muted-foreground">No tasks yet</p>
                        <p className="text-xs text-muted-foreground/60 mt-1">
                          {readOnly ||
                          localTaskAddMode === "none" ||
                          c.quickAddEnabled === false
                            ? "Drag tasks here"
                            : "Drag tasks here or create new"}
                        </p>
                      </div>
                    ) : (
                      list.map((t) => (
                        <TaskCard
                          key={t.id}
                          task={t}
                          onClick={() => setEditingTask(t)}
                          dragDisabled={
                            readOnly || (columnSortKinds[c.id] ?? BOARD_SORT_DEFAULT) !== "manual"
                          }
                          isMoveSaving={persistingMoveTaskId === t.id}
                        />
                      ))
                    )}
                  </SortableContext>
                </DroppableColumn>
              </div>
            );
          })}

          {/* Create Board card */}
          {!readOnly && (
            <button
              type="button"
              onClick={() => setOpenAddColumn(true)}
              className="flex h-auto min-h-[120px] w-72 min-w-72 shrink-0 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-muted-foreground/25 bg-muted/10 p-6 text-muted-foreground transition-all hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-dashed border-current">
                <Plus className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium">Create column</span>
            </button>
          )}
        </div>

        <DragOverlay dropAnimation={null}>
          {activeId ? (
            <div
              className={`
                flex gap-1 rounded-lg border-2 p-3 text-sm
                bg-white dark:bg-slate-800
                shadow-2xl
                rotate-[2deg] scale-105
                ${overInvalidColumn ? "border-muted-foreground/50 ring-2 ring-muted-foreground/30" : "border-primary/40 ring-2 ring-primary/15"}
              `}
              style={{ minWidth: 220, maxWidth: 340 }}
            >
              <div className="mt-0.5 flex h-7 w-6 shrink-0 items-center justify-center text-muted-foreground/50">
                <GripVertical className="h-4 w-4" aria-hidden />
              </div>
              <span className="min-w-0 flex-1 font-medium leading-snug">
                {items.find((t) => t.id === activeId)?.title}
              </span>
              {overInvalidColumn && (
                <div className="mt-2 flex items-center gap-1.5 rounded-md bg-muted/80 px-2 py-1 text-xs text-muted-foreground">
                  <Ban className="h-3.5 w-3.5 shrink-0" />
                  <span>Drop not allowed</span>
                </div>
              )}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {!readOnly && (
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
          columns={cols}
          members={members}
          customerList={customerList}
          submitting={submitting}
          setSubmitting={setSubmitting}
          initialColumnId={createSheetColumnId ?? sessionCreateColumnId ?? undefined}
          onTaskCreated={(task) => {
            persistCreateColumnSession(task.columnId);
            setItems((prev) => [...prev, task]);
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
            if (!v) setEditingTask(null);
          }}
          task={editingTask}
          readOnly={readOnly}
          boardId={boardId}
          columns={cols}
          members={members}
          customerList={customerList}
          submitting={submitting}
          setSubmitting={setSubmitting}
          executeEditTaskPatch={executeEditTaskPatch}
          onUnassignAssignee={handleUnassignAssignee}
          onTaskDeleted={(id) => setItems((prev) => prev.filter((t) => t.id !== id))}
          onAfterMutate={() => router.refresh()}
          onTaskCloned={(newTaskId) => setPendingScrollTaskId(newTaskId)}
          onTaskTimeSummaryChange={handleTaskTimeSummaryChange}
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
        <>
          <DuplicateBoardDialog
            open={duplicateBoardOpen}
            onOpenChange={setDuplicateBoardOpen}
            boardId={boardId}
            boardName={boardName}
            taskCount={items.length}
          />
          {duplicateColumnRequest ? (
            <DuplicateColumnDialog
              key={duplicateColumnRequest.columnId}
              open
              onOpenChange={(v) => {
                if (!v) setDuplicateColumnRequest(null);
              }}
              boardId={boardId}
              columnId={duplicateColumnRequest.columnId}
              columnName={duplicateColumnRequest.columnName}
              taskCountInColumn={duplicateColumnRequest.taskCount}
              onSuccess={({ column }) => {
                setCols((prev) =>
                  [...prev, column].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
                );
                setDuplicateColumnRequest(null);
                router.refresh();
              }}
            />
          ) : null}
        </>
      )}

      {canManageWorkflow ? (
        <BoardSettingsSheet
          open={boardSettingsOpen}
          onOpenChange={setBoardSettingsOpen}
          boardId={boardId}
          boardName={boardName}
          initialTaskAddMode={localTaskAddMode}
          defaultTab={boardSettingsDefaultTab}
          onDuplicateBoard={() => setDuplicateBoardOpen(true)}
          onClose={() => router.refresh()}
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

