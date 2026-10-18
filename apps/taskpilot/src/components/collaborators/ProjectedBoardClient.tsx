"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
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
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { toast } from "sonner";
import { LayoutGrid, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { BoardColumn } from "@/components/board/BoardColumn";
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

interface ProjectedBoardClientProps {
  boardId: string;
  /** Neutral title (the owner's board name stays private). */
  title: string;
  workspaceName?: string;
  columns: ColumnDTO[];
  tasks: ProjectedTaskCard[];
  selectedTaskId?: string | null;
}

const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
const plain = (html: string | null) => (html ?? "").replace(/<[^>]*>/g, " ").toLowerCase();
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
    delegationLabel: t.upstreamName ? `From ${t.upstreamName}` : null,
  };
}

/**
 * A collaborator's restricted view of another organization's board, in the same board layout
 * the owner uses (workflow columns and task cards from BoardColumn/TaskCard): only the tasks
 * delegated to the viewer's organization, with search, a priority filter, per-column sorting and
 * Compact/Comfortable cards. Dragging a card to another column changes its status (the same move
 * route as the owner's board, checked by the server); cards are never reordered within a column,
 * because that order is the owner's. Board-level editing stays off: no adding tasks, no column
 * rename/delete or settings. The server enforces all of this — this view only mirrors it.
 */
export function ProjectedBoardClient({ boardId, title, workspaceName = "Workspace", columns, tasks: serverTasks }: ProjectedBoardClientProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState<"" | (typeof PRIORITIES)[number]>("");
  const [tasks, setTasks] = useState(serverTasks);
  const [movingTaskId, setMovingTaskId] = useState<string | null>(null);
  const [columnSorts, setColumnSorts] = useState<Record<string, BoardSortKind>>({});
  const [cardDensity, setCardDensity] = useState<CardDensity>(CARD_DENSITY_DEFAULT);
  const [densityOverrides, setDensityOverrides] = useState<Set<string>>(new Set());
  const columnIds = useMemo(() => columns.map((c) => c.id), [columns]);
  const columnIdsKey = columnIds.join(",");

  useEffect(() => setTasks(serverTasks), [serverTasks]);
  // Stored preferences are read after mount (as on the owner's board), so server HTML matches.
  useLayoutEffect(() => {
    setColumnSorts(parseStoredColumnSorts(prefsKey(boardId), columnIdsKey ? columnIdsKey.split(",") : []));
    setCardDensity(parseStoredCardDensity(prefsKey(boardId)));
    setDensityOverrides(new Set());
  }, [boardId, columnIdsKey]);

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

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter(
      (t) =>
        (!q || t.title.toLowerCase().includes(q) || plain(t.description).includes(q)) &&
        (!priority || t.priority === priority)
    );
  }, [tasks, query, priority]);

  const byColumn = useMemo(() => {
    const map = new Map<string, TaskDTO[]>();
    for (const t of [...visible].sort((a, b) => a.position - b.position)) {
      const list = map.get(t.columnId) ?? [];
      list.push(toTaskDTO(t));
      map.set(t.columnId, list);
    }
    for (const [columnId, list] of map) {
      const kind = columnSorts[columnId] ?? BOARD_SORT_DEFAULT;
      if (kind !== BOARD_SORT_DEFAULT) list.sort((a, b) => compareTasksForBoardSort(a, b, kind));
    }
    return map;
  }, [visible, columnSorts]);

  const filtering = query.trim() !== "" || priority !== "";

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="delegated-board">
      <div className="border-b border-border bg-background px-3 pb-2.5 pt-3 sm:px-5 sm:pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <LayoutGrid className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold tracking-tight text-foreground">{title}</h1>
              <p className="truncate text-xs text-muted-foreground">Tasks delegated to {workspaceName}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CardDensityToggle
              cardDensity={cardDensity}
              onCardDensityChange={(d) => {
                setCardDensity(d);
                writeStoredCardDensity(prefsKey(boardId), d);
                setDensityOverrides(new Set());
              }}
            />
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title or description..."
                className="h-9 w-64 pl-8"
                aria-label="Search delegated tasks"
              />
            </div>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>Priority</span>
              <select
                aria-label="Priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as typeof priority)}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="">All</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p[0].toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>

      {filtering && visible.length === 0 ? (
        <p className="px-5 py-3 text-sm text-muted-foreground" role="status">
          No delegated tasks match your search or filter.
        </p>
      ) : null}

      {/* Same columns and cards as the owner's board, read-only at board level. */}
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={onDragEnd}>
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
                onOpenTask={(t) => router.push(delegatedBoardTaskHref(boardId, t.id), { scroll: false })}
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
      </DndContext>
    </div>
  );
}
