"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { DndContext } from "@dnd-kit/core";
import { LayoutGrid, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { BoardColumn } from "@/components/board/BoardColumn";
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
 * delegated to the viewer's organization, with search and a priority filter. Every board-level
 * control stays off (read-only columns: no adding tasks, no column menus or settings, no drag);
 * a task opens in the task panel, whose status control changes the one canonical task. The
 * server enforces all of this — this view only mirrors it.
 */
export function ProjectedBoardClient({ boardId, title, workspaceName = "Workspace", columns, tasks }: ProjectedBoardClientProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState<"" | (typeof PRIORITIES)[number]>("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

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
    return map;
  }, [visible]);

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
      <DndContext sensors={[]}>
        <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto p-4 sm:gap-5 sm:p-6">
          {columns.map((c) => (
            <div key={c.id} className="flex h-full min-h-0" data-testid="projected-column" data-column-name={c.name}>
              <BoardColumn
                column={c}
                tasks={byColumn.get(c.id) ?? []}
                columnSort="manual"
                readOnly
                localTaskAddMode="none"
                isDeleting={false}
                deletingColumnId={null}
                quickAddValue=""
                quickAddBusy={false}
                activeId={null}
                sourceColumnId={null}
                canMoveTo={() => false}
                persistingMoveTaskId={null}
                onOpenTask={(t) => router.push(delegatedBoardTaskHref(boardId, t.id), { scroll: false })}
                isTaskExpanded={(id) => expanded.has(id)}
                onToggleTaskExpanded={(id) =>
                  setExpanded((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                  })
                }
                onSortChange={noop}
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
