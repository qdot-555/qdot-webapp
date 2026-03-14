"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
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
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import BoardSwitcher from "@/components/board/BoardSwitcher";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Search, MoreHorizontal, Pencil, Trash2, Plus } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

export type ColumnDTO = { id: string; name: string; position?: number };
export type TaskDTO = {
  id: string;
  title: string;
  description?: string | null;
  columnId: string;
  position?: number;
  priority?: "low" | "medium" | "high" | "urgent";
  assigneeUserId?: string | null;
  customerId?: string | null;
  dueDate?: string | null;
  assigneeDisplayName?: string | null;
  assigneeAvatarUrl?: string | null;
};

const PRIORITY_COLORS: Record<string, string> = {
  low: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  medium: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  high: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
  urgent: "bg-red-500/15 text-red-700 dark:text-red-400",
};

function formatDueDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  const isOverdue = d < today;
  const formatted = d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: d.getFullYear() !== today.getFullYear() ? "numeric" : undefined });
  return isOverdue ? `${formatted} (overdue)` : formatted;
}

function TaskCard({ task, onClick, dragDisabled }: { readonly task: TaskDTO; readonly onClick?: () => void; readonly dragDisabled?: boolean }) {
  const { id, title, priority, assigneeDisplayName, assigneeAvatarUrl, dueDate } = task;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: dragDisabled });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    scale: isDragging ? 1.02 : 1,
    cursor: isDragging ? "grabbing" : "pointer",
  };
  const priorityClass = PRIORITY_COLORS[priority ?? "medium"] ?? PRIORITY_COLORS.medium;
  const dueStr = formatDueDate(dueDate);
  const isOverdue = dueStr?.includes("overdue");
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(dragDisabled ? {} : { ...attributes, ...listeners })}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick();
        }
      }}
      role="button"
      tabIndex={0}
      className={`
        group relative rounded-lg border p-3 mb-2.5 text-sm
        bg-white dark:bg-slate-800
        shadow-sm hover:shadow-md
        transition-all duration-200 ease-out
        hover:border-primary/30 hover:-translate-y-0.5
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
        ${isDragging ? "shadow-lg ring-2 ring-primary/20" : ""}
      `}
    >
      {/* Drag handle indicator */}
      <div className="absolute left-1 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-40 transition-opacity pointer-events-none">
        <svg className="h-4 w-4 text-muted-foreground" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="9" cy="6" r="1.5" />
          <circle cx="15" cy="6" r="1.5" />
          <circle cx="9" cy="12" r="1.5" />
          <circle cx="15" cy="12" r="1.5" />
          <circle cx="9" cy="18" r="1.5" />
          <circle cx="15" cy="18" r="1.5" />
        </svg>
      </div>
      <div className="pl-4 space-y-2">
        <div className="flex items-start gap-2">
          <span className="flex-1 min-w-0">{title}</span>
          {priority && (
            <span className={`shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded ${priorityClass}`}>
              {priority}
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          {assigneeDisplayName && (
            <div className="flex items-center gap-1.5 min-w-0">
              <Avatar className="h-5 w-5">
                <AvatarImage src={assigneeAvatarUrl ?? undefined} />
                <AvatarFallback className="text-[10px]">
                  {assigneeDisplayName.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="truncate">{assigneeDisplayName}</span>
            </div>
          )}
          {dueStr && (
            <span className={`shrink-0 ${isOverdue ? "text-red-600 dark:text-red-400 font-medium" : ""}`}>
              {dueStr}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function DroppableColumn({ id, children }: { readonly id: string; readonly children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={`flex-1 overflow-y-auto px-3 py-2 transition-colors duration-150 rounded-b-lg ${isOver ? "bg-primary/5 ring-1 ring-inset ring-primary/20" : ""}`}
    >
      {children}
    </div>
  );
}

type Member = { userId: string; displayName: string; avatarUrl: string | null };

export default function BoardClient({ boardName, columns, tasks, boardId, boardOrgId, boardWorkspaceId, readOnly = false }: { readonly boardName: string; readonly columns: ColumnDTO[]; readonly tasks: TaskDTO[]; readonly boardId: string; readonly boardOrgId: string; readonly boardWorkspaceId: string; readonly readOnly?: boolean }) {
  const [cols, setCols] = useState(columns);
  const [items, setItems] = useState(tasks);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterAssignee, setFilterAssignee] = useState<string | null>(null);
  const [filterPriority, setFilterPriority] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [customerList, setCustomerList] = useState<{ id: string; customerName: string; email: string }[]>([]);
  const router = useRouter();
  const [openCreate, setOpenCreate] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskDTO | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [openAddColumn, setOpenAddColumn] = useState(false);
  const [addColumnName, setAddColumnName] = useState("");
  const [isAddingColumn, setIsAddingColumn] = useState(false);
  const [renamingColumnId, setRenamingColumnId] = useState<string | null>(null);
  const [renameColumnName, setRenameColumnName] = useState("");
  const [deletingColumnId, setDeletingColumnId] = useState<string | null>(null);
  const sourceColumnIdRef = useRef<string | null>(null);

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

  const CreateSchema = z.object({
    title: z.string().min(1, "Title is required"),
    description: z.string().max(4000).optional().nullable(),
    columnId: z.string().uuid(),
    priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
    assigneeUserId: z.string().uuid().optional().nullable(),
    customerId: z.string().uuid().optional().nullable(),
    dueDate: z.string().optional().nullable(),
  });
  const createForm = useForm<z.infer<typeof CreateSchema>>({
    resolver: zodResolver(CreateSchema),
    defaultValues: {
      title: "",
      description: "",
      columnId: cols[0]?.id ?? "",
      priority: "medium",
      assigneeUserId: null,
      customerId: null,
      dueDate: "",
    },
  });

  const EditSchema = CreateSchema;
  const editForm = useForm<z.infer<typeof EditSchema>>({
    resolver: zodResolver(EditSchema),
    defaultValues: {
      title: "",
      description: "",
      columnId: cols[0]?.id ?? "",
      priority: "medium",
      assigneeUserId: null,
      customerId: null,
      dueDate: "",
    },
  });

  useEffect(() => {
    if (editingTask) {
      editForm.reset({
        title: editingTask.title,
        description: editingTask.description ?? "",
        columnId: editingTask.columnId,
        priority: editingTask.priority ?? "medium",
        assigneeUserId: editingTask.assigneeUserId ?? null,
        customerId: editingTask.customerId ?? null,
        dueDate: editingTask.dueDate ? editingTask.dueDate.slice(0, 10) : "",
      });
    }
  }, [editingTask, editForm]);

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
    // keep stable order by position then title
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.title.localeCompare(b.title));
    }
    return map;
  }, [cols, filteredItems]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: readOnly ? 999999 : 5 } }),
    useSensor(TouchSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  async function persistMove(taskId: string, toColumnId: string, newIndex: number) {
    try {
      await fetch("/api/tasks/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardId, taskId, toColumnId, newIndex }),
      });
    } catch (e) {
      // ignore in dev; optimistic UI remains
      console.warn("persistMove failed", e);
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
      toast.success("Column added");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add column");
    } finally {
      setIsAddingColumn(false);
    }
  }

  async function handleDeleteColumn(columnId: string, columnName: string) {
    if (deletingColumnId) return;
    if (!confirm(`Delete "${columnName}"? Tasks will be moved to another column.`)) return;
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
    if (!over) return;

    const activeContainer = findContainerId(String(active.id));
    const overContainer = findContainerId(String(over.id));
    if (!activeContainer || !overContainer || activeContainer === overContainer) return;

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
    const sourceColumnId = sourceColumnIdRef.current;
    sourceColumnIdRef.current = null;
    if (!over) return;

    let fromColumnId = findContainerId(String(active.id));
    const toColumnId = findContainerId(String(over.id));
    // onDragOver mutates state before onDragEnd, so findContainerId(active.id) returns the NEW column.
    // Use source column from drag start to detect cross-column moves.
    if (sourceColumnId && sourceColumnId !== toColumnId) {
      fromColumnId = sourceColumnId;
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
      persistMove(String(active.id), toColumnId, insertIndex);
    } else {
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
      persistMove(String(active.id), toColumnId, insertIndex);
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
              <Button
                variant="default"
                size="sm"
                onClick={() => setOpenCreate(true)}
                className="shadow-sm hover:shadow-md transition-shadow shrink-0"
              >
                <svg className="w-4 h-4 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                Add Task
              </Button>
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
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => { setOpenAddColumn(true); setAddColumnName(""); }}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Add column
            </Button>
          )}
        </div>
      </div>

      {/* Columns */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={(e) => {
          setActiveId(String(e.active.id));
          sourceColumnIdRef.current = findContainerId(String(e.active.id));
        }}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setActiveId(null);
          sourceColumnIdRef.current = null;
        }}
      >
        <div className="flex-1 grid gap-4 lg:gap-5 p-4 sm:p-6 pt-4 overflow-auto" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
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
                  relative min-w-72 flex flex-col h-full rounded-xl border-2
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
                            <Button variant="ghost" size="icon" className="h-7 w-7" disabled={isDeleting}>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => { setRenamingColumnId(c.id); setRenameColumnName(c.name); }}>
                              <Pencil className="h-4 w-4" />
                              Rename
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              disabled={deletingColumnId !== null}
                              onClick={() => handleDeleteColumn(c.id, c.name)}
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
                </div>

                {/* Tasks Container */}
                <DroppableColumn id={c.id}>
                  <SortableContext items={list.map((t) => t.id)}>
                    {list.length === 0 ? (
                      <div className="rounded-lg border-2 border-dashed border-muted-foreground/20 p-4 text-center">
                        <p className="text-xs text-muted-foreground">No tasks yet</p>
                        <p className="text-xs text-muted-foreground/60 mt-1">Drag tasks here or create new</p>
                      </div>
                    ) : (
                      list.map((t) => (
                        <TaskCard key={t.id} task={t} onClick={() => setEditingTask(t)} dragDisabled={readOnly} />
                      ))
                    )}
                  </SortableContext>
                </DroppableColumn>
              </div>
            );
          })}
        </div>

        <DragOverlay dropAnimation={null}>
          {activeId ? (
            <div
              className="
                relative rounded-lg border-2 border-primary/40 p-4 text-sm
                bg-white dark:bg-slate-800
                shadow-2xl ring-2 ring-primary/15
                rotate-[2deg] scale-105
              "
              style={{ minWidth: 220, maxWidth: 340 }}
            >
              <div className="absolute left-1.5 top-1/2 -translate-y-1/2 opacity-50">
                <svg className="h-4 w-4 text-muted-foreground" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="9" cy="6" r="1.5" />
                  <circle cx="15" cy="6" r="1.5" />
                  <circle cx="9" cy="12" r="1.5" />
                  <circle cx="15" cy="12" r="1.5" />
                  <circle cx="9" cy="18" r="1.5" />
                  <circle cx="15" cy="18" r="1.5" />
                </svg>
              </div>
              <span className="block pl-5 font-medium">{items.find((t) => t.id === activeId)?.title}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Create Task Dialog */}
      <Dialog open={openCreate} onOpenChange={(v) => { setOpenCreate(v); if (!v) createForm.reset(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New Task</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={createForm.handleSubmit(async (values) => {
              try {
                setSubmitting(true);
                const res = await fetch("/api/tasks", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    boardId,
                    orgId: boardOrgId,
                    workspaceId: boardWorkspaceId,
                    columnId: values.columnId,
                    title: values.title,
                    description: values.description || null,
                    priority: values.priority ?? "medium",
                    assigneeUserId: values.assigneeUserId || null,
                    customerId: values.customerId || null,
                    dueDate: values.dueDate || null,
                  }),
                });
                const data = await res.json();
                if (!res.ok || !data.ok) throw new Error(data.error || "Failed to create task");
                const raw = data.task as { id: string; title: string; description?: string | null; columnId: string; position?: number; priority?: string; assigneeUserId?: string | null; customerId?: string | null; dueDate?: string | null };
                const assignee = raw.assigneeUserId ? members.find((m) => m.userId === raw.assigneeUserId) : null;
                const task: TaskDTO = {
                  ...raw,
                  priority: (raw.priority as TaskDTO["priority"]) ?? "medium",
                  customerId: raw.customerId ?? null,
                  assigneeDisplayName: assignee?.displayName ?? null,
                  assigneeAvatarUrl: assignee?.avatarUrl ?? null,
                };
                setItems((prev) => [...prev, task]);
                toast.success("Task created");
                setOpenCreate(false);
                createForm.reset();
                router.refresh();
              } catch (e: unknown) {
                const msg = e instanceof Error ? e.message : String(e);
                toast.error(msg || "Error creating task");
              } finally {
                setSubmitting(false);
              }
            })}
            className="space-y-3"
          >
            <div className="space-y-1">
              <div className="text-sm">Title</div>
              <Input {...createForm.register("title")} placeholder="Task title" />
              {createForm.formState.errors.title && (
                <p className="text-xs text-red-500">{createForm.formState.errors.title.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <div className="text-sm">Description</div>
              <Textarea {...createForm.register("description")} placeholder="Optional details" rows={4} />
            </div>
            <div className="space-y-1">
              <div className="text-sm">Column</div>
              <Select value={createForm.watch("columnId")} onValueChange={(v) => createForm.setValue("columnId", v)}>
                <SelectTrigger><SelectValue placeholder="Select column" /></SelectTrigger>
                <SelectContent>
                  {cols.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {createForm.formState.errors.columnId && (
                <p className="text-xs text-red-500">{createForm.formState.errors.columnId.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <div className="text-sm">Customer</div>
              <Select value={createForm.watch("customerId") ?? "none"} onValueChange={(v) => createForm.setValue("customerId", v === "none" ? null : v)}>
                <SelectTrigger><SelectValue placeholder="No customer" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No customer</SelectItem>
                  {customerList.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.customerName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {customerList.length === 0 && (
                <p className="text-xs text-muted-foreground">No customers yet. <Link href="/settings/customers" className="underline">Add in Settings</Link></p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="text-sm">Priority</div>
                <Select value={createForm.watch("priority") ?? "medium"} onValueChange={(v) => createForm.setValue("priority", v as "low" | "medium" | "high" | "urgent")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <div className="text-sm">Due date</div>
                <Input
                  type="date"
                  {...createForm.register("dueDate")}
                  className="w-full"
                />
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-sm">Assignee</div>
              <Select value={createForm.watch("assigneeUserId") ?? "none"} onValueChange={(v) => createForm.setValue("assigneeUserId", v === "none" ? null : v)}>
                <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unassigned</SelectItem>
                  {members.map((m) => (
                    <SelectItem key={m.userId} value={m.userId}>{m.displayName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenCreate(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting} loadingText="Creating task...">
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Task Dialog */}
      <Dialog open={!!editingTask} onOpenChange={(v) => { if (!v) setEditingTask(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{readOnly ? "Task Details" : "Edit Task"}</DialogTitle>
          </DialogHeader>
          {readOnly && editingTask ? (
            <div className="space-y-3">
              <div>
                <div className="text-sm text-muted-foreground">Title</div>
                <p className="font-medium">{editingTask.title}</p>
              </div>
              {editingTask.description && (
                <div>
                  <div className="text-sm text-muted-foreground">Description</div>
                  <p className="text-sm whitespace-pre-wrap">{editingTask.description}</p>
                </div>
              )}
              <div>
                <div className="text-sm text-muted-foreground">Column</div>
                <p className="text-sm">{cols.find((c) => c.id === editingTask.columnId)?.name ?? editingTask.columnId}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-sm text-muted-foreground">Priority</div>
                  <p className="text-sm capitalize">{editingTask.priority ?? "medium"}</p>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Due date</div>
                  <p className="text-sm">{editingTask.dueDate ? new Date(editingTask.dueDate).toLocaleDateString() : "-"}</p>
                </div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Assignee</div>
                <p className="text-sm">{editingTask.assigneeDisplayName ?? "Unassigned"}</p>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingTask(null)}>
                  Close
                </Button>
              </DialogFooter>
            </div>
          ) : (
          <form
            onSubmit={editForm.handleSubmit(async (values) => {
              if (!editingTask) return;
              try {
                setSubmitting(true);
                const res = await fetch(`/api/tasks/${editingTask.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    title: values.title,
                    description: values.description || null,
                    columnId: values.columnId,
                    boardId,
                    priority: values.priority ?? "medium",
                    assigneeUserId: values.assigneeUserId ?? null,
                    customerId: values.customerId ?? null,
                    dueDate: values.dueDate || null,
                  }),
                });
                const data = await res.json();
                if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update task");

                const assignee = values.assigneeUserId ? members.find((m) => m.userId === values.assigneeUserId) : null;
                setItems((prev) =>
                  prev.map((t) =>
                    t.id === editingTask.id
                      ? {
                          ...t,
                          title: values.title,
                          description: values.description || null,
                          columnId: values.columnId,
                          priority: (values.priority ?? "medium") as TaskDTO["priority"],
                          assigneeUserId: values.assigneeUserId ?? null,
                          customerId: values.customerId ?? null,
                          dueDate: values.dueDate || null,
                          assigneeDisplayName: assignee?.displayName ?? null,
                          assigneeAvatarUrl: assignee?.avatarUrl ?? null,
                        }
                      : t
                  )
                );
                toast.success("Task updated");
                setEditingTask(null);
                router.refresh();
              } catch (e: unknown) {
                const msg = e instanceof Error ? e.message : String(e);
                toast.error(msg || "Error updating task");
              } finally {
                setSubmitting(false);
              }
            })}
            className="space-y-3"
          >
            <div className="space-y-1">
              <div className="text-sm">Title</div>
              <Input {...editForm.register("title")} placeholder="Task title" />
              {editForm.formState.errors.title && (
                <p className="text-xs text-red-500">{editForm.formState.errors.title.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <div className="text-sm">Description</div>
              <Textarea {...editForm.register("description")} placeholder="Optional details" rows={4} />
            </div>
            <div className="space-y-1">
              <div className="text-sm">Column</div>
              <Select value={editForm.watch("columnId")} onValueChange={(v) => editForm.setValue("columnId", v)}>
                <SelectTrigger><SelectValue placeholder="Select column" /></SelectTrigger>
                <SelectContent>
                  {cols.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {editForm.formState.errors.columnId && (
                <p className="text-xs text-red-500">{editForm.formState.errors.columnId.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <div className="text-sm">Customer</div>
              <Select value={editForm.watch("customerId") ?? "none"} onValueChange={(v) => editForm.setValue("customerId", v === "none" ? null : v)}>
                <SelectTrigger><SelectValue placeholder="No customer" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No customer</SelectItem>
                  {customerList.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.customerName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <div className="text-sm">Priority</div>
                <Select value={editForm.watch("priority") ?? "medium"} onValueChange={(v) => editForm.setValue("priority", v as "low" | "medium" | "high" | "urgent")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <div className="text-sm">Due date</div>
                <Input
                  type="date"
                  {...editForm.register("dueDate")}
                  className="w-full"
                />
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-sm">Assignee</div>
              <Select value={editForm.watch("assigneeUserId") ?? "none"} onValueChange={(v) => editForm.setValue("assigneeUserId", v === "none" ? null : v)}>
                <SelectTrigger><SelectValue placeholder="Unassigned" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unassigned</SelectItem>
                  {members.map((m) => (
                    <SelectItem key={m.userId} value={m.userId}>{m.displayName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter className="justify-between">
              <Button
                type="button"
                variant="destructive"
                loading={submitting}
                loadingText="Deleting task..."
                onClick={async () => {
                  if (!editingTask) return;
                  if (!confirm("Delete this task?")) return;
                  try {
                    setSubmitting(true);
                    const res = await fetch(`/api/tasks/${editingTask.id}`, { method: "DELETE" });
                    const data = await res.json();
                    if (!res.ok || !data.ok) throw new Error(data.error || "Failed to delete");
                    setItems((prev) => prev.filter((t) => t.id !== editingTask.id));
                    toast.success("Task deleted");
                    setEditingTask(null);
                    router.refresh();
                  } catch (e: unknown) {
                    const msg = e instanceof Error ? e.message : String(e);
                    toast.error(msg || "Error deleting task");
                  } finally {
                    setSubmitting(false);
                  }
                }}
              >
                Delete
              </Button>
              <div className="space-x-2">
                <Button type="button" variant="outline" onClick={() => setEditingTask(null)} disabled={submitting}>
                  Cancel
                </Button>
                <Button type="submit" loading={submitting} loadingText="Saving changes...">
                  Save
                </Button>
              </div>
            </DialogFooter>
          </form>
          )}
        </DialogContent>
      </Dialog>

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
    </div>
  );
}

