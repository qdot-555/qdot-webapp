"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useHydrated } from "@/lib/use-hydrated";
import { useRouter } from "next/navigation";
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { toast } from "sonner";
import { Building2, Columns3, LayoutGrid, Search, X } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BoardFilterPopover } from "@/components/board/BoardFilterPopover";
import { BoardMenu } from "@/components/board/BoardMenu";
import { applyBoardFilters, type BoardDueFilter } from "@/lib/board-filters";
import { BoardColumn } from "@/components/board/BoardColumn";
import { BoardDragOverlay } from "@/components/board/BoardDragOverlay";
import { CardDensityToggle } from "@/components/board/CardDensityToggle";
import {
  BOARD_SORT_DEFAULT,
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
import { resolveProjectedMove } from "@/lib/tasks/projected-board-moves";
import type { ColumnDTO, TaskDTO } from "@/components/board/board-types";
import type { ProjectedTaskCard } from "@/lib/tasks/delegated-board";
import { delegatedBoardTaskHref } from "@/lib/tasks/collaboration-links";
import { TaskDetailClient, type TaskDetailClientProps } from "@/app/tasks/[taskId]/TaskDetailClient";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ManageColumnsDialog } from "./ManageColumnsDialog";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { PartnershipNav } from "@/lib/tasks/partnership-boards";

/** The task panel's data, as the server builds it for this board (same checks as the page). */
export type ProjectedTaskPanel = Omit<TaskDetailClientProps, "backdrop" | "closeHref" | "onClose">;

interface ProjectedBoardClientProps {
  boardId: string;
  /** Neutral title (the owner's board name stays private). */
  title: string;
  workspaceName?: string;
  columns: ColumnDTO[];
  tasks: ProjectedTaskCard[];
  selectedTaskId?: string | null;
  /** The panel of the task in the URL on a direct link or a refresh (server-rendered). */
  initialPanel?: ProjectedTaskPanel | null;
  /** A collaboration board: shared by the two organizations, so the partner may add columns. */
  isCollaborationBoard?: boolean;
  /**
   * The owner's view of its partnership board: cards open next to their original (the split
   * view) at these links instead of in a panel here.
   */
  taskHrefs?: Record<string, string> | null;
  /** Owners and admins manage the partnership (its columns); members and viewers only work on tasks. */
  canManagePartnership?: boolean;
  /** The other organization of a partnership board, for its wording. */
  partnerName?: string | null;
  /** The switch between the two directions of the partnership and its list. */
  nav?: PartnershipNav | null;
}

const noop = () => {};
/** Per-browser view preferences for a projection are kept apart from the owner's board ones. */
const prefsKey = (boardId: string) => `collab:${boardId}`;

/** A projected card in the board's task shape: the collaborator's own data only. */
function toTaskDTO(t: ProjectedTaskCard): TaskDTO {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    columnId: t.columnId,
    position: t.position,
    priority: t.priority,
    dueDate: t.dueDate,
    completedAt: t.completedAt,
    assignees: t.assignees,
    collaborators: [],
    customers: [],
    isDelegated: true,
    delegationLabel: t.stateLabel ?? (t.upstreamName ? `From ${t.upstreamName}` : null),
    collaborationSummary: t.collaborationSummary ?? null,
  };
}

/**
 * A collaborator's restricted view of another organization's board, in the same board layout
 * the owner uses (workflow columns and task cards from BoardColumn/TaskCard): only the tasks
 * delegated to the viewer's organization, with the owner's toolbar (search, Filters, Compact/
 * Comfortable, and the board menu with every option disabled) and per-column sorting. Dragging a card to another column changes its status (the same move
 * route as the owner's board, checked by the server); cards are never reordered within a column,
 * because that order is the owner's. Board-level editing stays off: no adding tasks, no column
 * rename/delete or settings. The server enforces all of this — this view only mirrors it.
 */
export function ProjectedBoardClient({
  boardId,
  title,
  workspaceName = "Workspace",
  columns,
  tasks: serverTasks,
  initialPanel = null,
  isCollaborationBoard = false,
  taskHrefs = null,
  canManagePartnership = true,
  partnerName = null,
  nav = null,
}: ProjectedBoardClientProps) {
  const router = useRouter();

  // The open task panel lives here, like the owner's board: opening and closing only update the
  // URL (no page navigation), so a quick reopen can never hit a half-finished close. The data
  // comes from the read-only panel API, which runs the board page's own checks.
  const boardHref = `/collaborations/board/${boardId}`;
  const [panel, setPanel] = useState<{ taskId: string; props: ProjectedTaskPanel | null } | null>(
    initialPanel ? { taskId: initialPanel.task.id, props: initialPanel } : null
  );
  const panelRef = useRef(panel);
  /** The current history entry was added by openTask (so closing can pop it). */
  const pushedTaskEntry = useRef(false);
  useLayoutEffect(() => {
    panelRef.current = panel;
  });
  const panelRequest = useRef<AbortController | null>(null);

  // A refresh (after a save) brings fresh data for the task in the URL.
  const [seenInitialPanel, setSeenInitialPanel] = useState(initialPanel);
  if (seenInitialPanel !== initialPanel) {
    setSeenInitialPanel(initialPanel);
    if (initialPanel) {
      setPanel((p) => (p && p.taskId === initialPanel.task.id ? { taskId: p.taskId, props: initialPanel } : p));
    }
  }

  const loadPanel = useCallback(
    async (taskId: string) => {
      panelRequest.current?.abort();
      const request = new AbortController();
      panelRequest.current = request;
      setPanel({ taskId, props: null });
      try {
        const res = await fetch(`/api/collaborations/board/${boardId}/tasks/${taskId}`, { signal: request.signal, cache: "no-store" });
        const data = (await res.json().catch(() => null)) as { ok?: boolean; panel?: ProjectedTaskPanel } | null;
        if (request.signal.aborted) return;
        if (!res.ok || !data?.ok || !data.panel) {
          setPanel(null);
          window.history.replaceState(null, "", boardHref);
          toast.error("This task is no longer available");
          return;
        }
        setPanel((p) => (p?.taskId === taskId ? { taskId, props: data.panel! } : p));
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setPanel(null);
        window.history.replaceState(null, "", boardHref);
        toast.error("Couldn't open the task. Try again.");
      }
    },
    [boardId, boardHref]
  );

  const openTask = useCallback(
    (taskId: string) => {
      // The owner's partnership board: the collaboration opens next to its original.
      const href = taskHrefs?.[taskId];
      if (href) {
        router.push(href);
        return;
      }
      if (panelRef.current?.taskId === taskId) return;
      // One history entry for the open panel: opening another task while one is open replaces it,
      // so closing (or Back) returns to the board, never to the task before.
      if (pushedTaskEntry.current) {
        window.history.replaceState(null, "", delegatedBoardTaskHref(boardId, taskId));
      } else {
        window.history.pushState(null, "", delegatedBoardTaskHref(boardId, taskId));
        pushedTaskEntry.current = true;
      }
      void loadPanel(taskId);
    },
    [boardId, loadPanel, taskHrefs, router]
  );

  const closeTask = useCallback(() => {
    panelRequest.current?.abort();
    setPanel(null);
    if (pushedTaskEntry.current) {
      // Drop the entry opening the task added, instead of leaving a copy of the board behind it
      // (Back would then seem to do nothing). popstate below sees no task and keeps it closed.
      pushedTaskEntry.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", boardHref);
    }
  }, [boardHref]);

  // Back / forward follow the URL.
  useEffect(() => {
    const onPop = () => {
      const taskId = new URLSearchParams(window.location.search).get("task");
      // Moving through history: a task entry (e.g. Forward to it) sits on top of the board entry
      // openTask added it over; the board entry has nothing to pop.
      pushedTaskEntry.current = Boolean(taskId);
      if (!taskId) {
        panelRequest.current?.abort();
        setPanel(null);
      } else if (taskId !== panelRef.current?.taskId) {
        void loadPanel(taskId);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [loadPanel]);
  useEffect(() => () => panelRequest.current?.abort(), []);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filterAssignee, setFilterAssignee] = useState<string | null>(null);
  const [filterPriority, setFilterPriority] = useState<string | null>(null);
  const [filterDue, setFilterDue] = useState<BoardDueFilter>(null);
  const [tasks, setTasks] = useState(serverTasks);
  const [movingTaskId, setMovingTaskId] = useState<string | null>(null);
  // The card being dragged, drawn floating above the columns (the same as the owner's board).
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const onDragStart = (event: DragStartEvent) => setDraggingTaskId(String(event.active.id));
  const [columnSorts, setColumnSorts] = useState<Record<string, BoardSortKind>>({});
  const [cardDensity, setCardDensity] = useState<CardDensity>(CARD_DENSITY_DEFAULT);
  const [densityOverrides, setDensityOverrides] = useState<Set<string>>(new Set());
  const columnIds = useMemo(() => columns.map((c) => c.id), [columns]);
  const columnIdsKey = columnIds.join(",");

  const [seenServerTasks, setSeenServerTasks] = useState(serverTasks);
  if (seenServerTasks !== serverTasks) {
    setSeenServerTasks(serverTasks);
    setTasks(serverTasks);
  }
  // Stored preferences are read once hydrated (as on the owner's board), so server HTML
  // matches, and again whenever the board or its column set changes.
  const hydrated = useHydrated();
  const storedPrefsKey = hydrated ? `${boardId}|${columnIdsKey}` : null;
  const [loadedPrefsKey, setLoadedPrefsKey] = useState<string | null>(null);
  if (storedPrefsKey !== null && loadedPrefsKey !== storedPrefsKey) {
    setLoadedPrefsKey(storedPrefsKey);
    setColumnSorts(parseStoredColumnSorts(prefsKey(boardId), columnIdsKey ? columnIdsKey.split(",") : []));
    setCardDensity(parseStoredCardDensity(prefsKey(boardId)));
    setDensityOverrides(new Set());
  }

  const isExpanded = useCallback(
    (taskId: string) => isTaskCardExpanded(taskId, cardDensity, densityOverrides),
    [cardDensity, densityOverrides]
  );
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  async function onDragEnd(event: DragEndEvent) {
    setDraggingTaskId(null);
    const move = resolveProjectedMove({
      tasks,
      columnIds,
      activeId: String(event.active.id),
      overId: event.over ? String(event.over.id) : null,
    });
    if (!move) return;
    const previous = tasks;
    // Optimistic: show the card in its new column, keep it last there (no reordering).
    setTasks((list) =>
      list.map((t) => (t.id === move.taskId ? { ...t, columnId: move.toColumnId, position: Number.MAX_SAFE_INTEGER } : t))
    );
    setMovingTaskId(move.taskId);
    try {
      const res = await fetch("/api/tasks/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          boardId,
          taskId: move.taskId,
          toColumnId: move.toColumnId,
          newIndex: previous.filter((t) => t.columnId === move.toColumnId).length,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Could not move the task");
      router.refresh();
    } catch (e) {
      setTasks(previous);
      toast.error(e instanceof Error ? e.message : "Could not move the task");
    } finally {
      setMovingTaskId(null);
    }
  }

  // The owner's board filters, over the collaborator's own data (own-org assignees, no customers).
  const visible = useMemo(
    () =>
      applyBoardFilters(tasks.map(toTaskDTO), {
        searchQuery: query,
        assignee: filterAssignee,
        priority: filterPriority,
        customerId: null,
        due: filterDue,
      }),
    [tasks, query, filterAssignee, filterPriority, filterDue]
  );
  const ownMembers = useMemo(() => {
    const byId = new Map<string, { userId: string; displayName: string; avatarUrl: string | null }>();
    for (const t of tasks) for (const a of t.assignees) byId.set(a.userId, { userId: a.userId, displayName: a.displayName ?? "Member", avatarUrl: a.avatarUrl });
    return [...byId.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [tasks]);
  const activeFilterCount = [filterAssignee, filterPriority, filterDue].filter((v) => v !== null).length;

  const byColumn = useMemo(() => {
    const map = new Map<string, TaskDTO[]>();
    for (const t of [...visible].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
      const list = map.get(t.columnId) ?? [];
      list.push(t);
      map.set(t.columnId, list);
    }
    for (const [columnId, list] of map) {
      const kind = columnSorts[columnId] ?? BOARD_SORT_DEFAULT;
      if (kind !== BOARD_SORT_DEFAULT) list.sort((a, b) => compareTasksForBoardSort(a, b, kind));
    }
    return map;
  }, [visible, columnSorts]);

  const filtering = query.trim() !== "" || activeFilterCount > 0;
  const clearAll = () => {
    setQuery("");
    setFilterAssignee(null);
    setFilterPriority(null);
    setFilterDue(null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="delegated-board">
      <div className="border-b border-border bg-background px-3 pb-2.5 pt-3 sm:px-5 sm:pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <LayoutGrid className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold tracking-tight text-foreground">{title}</h1>
              <p className="truncate text-xs text-muted-foreground">
                {isCollaborationBoard
                  ? `${serverTasks.length} ${serverTasks.length === 1 ? "task" : "tasks"} shared between ${workspaceName} and ${partnerName ?? "a collaborator"}`
                  : `Tasks delegated to ${workspaceName}`}
              </p>
              {nav ? <PartnershipSwitch nav={nav} /> : null}
            </div>
          </div>
          {/* Same order as the owner's toolbar: Search, Filters, Compact/Comfortable, board menu. */}
          <div className="flex flex-wrap items-center gap-2">
            {isCollaborationBoard && canManagePartnership && (
              <>
                <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => setColumnsOpen(true)}>
                  <Columns3 className="h-4 w-4" />
                  Columns
                </Button>
                <ManageColumnsDialog
                  open={columnsOpen}
                  onOpenChange={setColumnsOpen}
                  boardId={boardId}
                  partnerName={partnerName ?? "your collaborator"}
                  onChanged={() => router.refresh()}
                />
              </>
            )}
            <div className="relative min-w-[200px] flex-1 sm:min-w-[280px] sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title or description..."
                className={`h-9 w-full pl-8 text-sm sm:min-w-[280px] ${query ? "pr-8" : ""}`}
                aria-label="Search delegated tasks"
              />
              {query ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-0.5 top-1/2 h-7 w-7 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>
            <BoardFilterPopover
              filterAssignee={filterAssignee}
              onFilterAssigneeChange={setFilterAssignee}
              filterPriority={filterPriority}
              onFilterPriorityChange={setFilterPriority}
              filterCustomerId={null}
              onFilterCustomerIdChange={noop}
              filterDue={filterDue}
              onFilterDueChange={setFilterDue}
              members={ownMembers}
              customers={[]}
              showAssigneeFilter
              activeFilterCount={activeFilterCount}
            />
            <CardDensityToggle
              cardDensity={cardDensity}
              onCardDensityChange={(d) => {
                setCardDensity(d);
                writeStoredCardDensity(prefsKey(boardId), d);
                setDensityOverrides(new Set());
              }}
            />
            <BoardMenu
              canManageWorkflow={false}
              showDevRecurring={process.env.NODE_ENV === "development"}
              disabledReason={
                taskHrefs
                  ? // The owner's own partnership board: shared with the partner, so it is not edited like a board.
                    `This board is shared with ${partnerName ?? "your partner"}. Change its columns with Columns; open a task to work on it.`
                  : `Only the board owner's team can change this board. ${workspaceName} can move tasks between columns and manage its own assignees.`
              }
              extraItems={
                nav?.detailsHref ? (
                  <DropdownMenuItem asChild>
                    <Link href={nav.detailsHref}>
                      <Building2 className="h-4 w-4" />
                      Collaborator details
                    </Link>
                  </DropdownMenuItem>
                ) : null
              }
            />
          </div>
        </div>
        {filtering ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            {activeFilterCount > 0 || query ? (
              <Button variant="link" size="sm" className="h-auto p-0 text-xs text-muted-foreground" onClick={clearAll}>
                Clear all
              </Button>
            ) : null}
            <span className="text-muted-foreground">
              Showing {visible.length} of {tasks.length} tasks
            </span>
          </div>
        ) : null}
      </div>

      {filtering && visible.length === 0 ? (
        <p className="px-5 py-3 text-sm text-muted-foreground" role="status">
          No delegated tasks match your search or filter.
        </p>
      ) : null}

      {/* Same columns and cards as the owner's board, read-only at board level. */}
      <DndContext id={`projected-dnd-${boardId}`} sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDraggingTaskId(null)}>
        <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto p-4 sm:gap-5 sm:p-6">
          {columns.map((c) => (
            <div key={c.id} className="flex h-full min-h-0" data-testid="projected-column" data-column-name={c.name}>
              <BoardColumn
                column={c}
                tasks={byColumn.get(c.id) ?? []}
                columnSort={columnSorts[c.id] ?? BOARD_SORT_DEFAULT}
                readOnly
                sortOnlyMenu
                allowStatusDrag
                localTaskAddMode="none"
                isDeleting={false}
                deletingColumnId={null}
                quickAddValue=""
                quickAddBusy={false}
                activeId={null}
                sourceColumnId={null}
                canMoveTo={() => false}
                persistingMoveTaskId={movingTaskId}
                onOpenTask={(t) => openTask(t.id)}
                isTaskExpanded={isExpanded}
                onToggleTaskExpanded={(id) =>
                  setDensityOverrides((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                  })
                }
                onSortChange={(kind) =>
                  setColumnSorts((prev) => {
                    const next = { ...prev, [c.id]: kind };
                    writeStoredColumnSorts(prefsKey(boardId), next);
                    return next;
                  })
                }
                onRename={noop}
                onDelete={noop}
                onQuickAddChange={noop}
                onQuickAddSubmit={noop}
                onOpenFullForm={noop}
                quickAddInputRef={noop}
              />
            </div>
          ))}
        </div>
        <BoardDragOverlay title={draggingTaskId ? (tasks.find((t) => t.id === draggingTaskId)?.title ?? "") : null} />
      </DndContext>
      {panel?.props ? (
        <TaskDetailClient key={panel.taskId} {...panel.props} onClose={closeTask} />
      ) : panel ? (
        <Sheet open onOpenChange={(open) => { if (!open) closeTask(); }}>
          <SheetContent side="right" className="flex h-full w-full flex-col gap-4 border-l p-6 lg:max-w-4xl" data-testid="task-panel-loading">
            <SheetTitle className="sr-only">Opening task</SheetTitle>
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}

/** "Shared with us · Shared by us": the partnership's boards each way (only when both exist). */
function PartnershipSwitch({ nav }: { nav: PartnershipNav }) {
  if (!nav.incomingHref || !nav.outgoingHref) return null;
  const item = (href: string | null, label: string, active: boolean) =>
    href ? (
      <Link
        href={href}
        className={cn(
          "rounded px-2 py-0.5",
          active ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
        )}
        aria-current={active ? "page" : undefined}
      >
        {label}
      </Link>
    ) : null;
  return (
    <nav className="mt-1 flex items-center gap-1 text-xs" aria-label={`Work with ${nav.partnerName}`} data-testid="partnership-switch">
      {item(nav.incomingHref, "Shared with us", nav.current === "incoming")}
      {item(nav.outgoingHref, "Shared by us", nav.current === "outgoing")}
    </nav>
  );
}
