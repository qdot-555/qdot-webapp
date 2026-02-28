"use client";
import { useEffect, useMemo, useState } from "react";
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

export type ColumnDTO = { id: string; name: string; position?: number };
export type TaskDTO = { id: string; title: string; description?: string | null; columnId: string; position?: number };

function TaskCard({ id, title, onClick }: { readonly id: string; readonly title: string; readonly onClick?: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    scale: isDragging ? 1.02 : 1,
    cursor: isDragging ? 'grabbing' : 'pointer',
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={onClick}
      onKeyDown={(e) => { if (onClick && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClick(); } }}
      role="button"
      tabIndex={0}
      className={`
        group relative rounded-lg border p-3 mb-2.5 text-sm
        bg-white dark:bg-slate-800
        shadow-sm hover:shadow-md
        transition-all duration-200 ease-out
        hover:border-primary/30 hover:-translate-y-0.5
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring
        ${isDragging ? 'shadow-lg ring-2 ring-primary/20' : ''}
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
      <span className="block pl-4">{title}</span>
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

export default function BoardClient({ boardName, columns, tasks, boardId, boardOrgId, boardWorkspaceId }: { readonly boardName: string; readonly columns: ColumnDTO[]; readonly tasks: TaskDTO[]; readonly boardId: string; readonly boardOrgId: string; readonly boardWorkspaceId: string }) {
  const [cols] = useState(columns);
  const [items, setItems] = useState(tasks);
  const [activeId, setActiveId] = useState<string | null>(null);
  const router = useRouter();
  const [openCreate, setOpenCreate] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskDTO | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const CreateSchema = z.object({
    title: z.string().min(1, "Title is required"),
    description: z.string().max(4000).optional().nullable(),
    columnId: z.string().uuid(),
  });
  const createForm = useForm<z.infer<typeof CreateSchema>>({
    resolver: zodResolver(CreateSchema),
    defaultValues: { title: "", description: "", columnId: cols[0]?.id ?? "" },
  });

  const EditSchema = CreateSchema;
  const editForm = useForm<z.infer<typeof EditSchema>>({
    resolver: zodResolver(EditSchema),
    defaultValues: { title: "", description: "", columnId: cols[0]?.id ?? "" },
  });

  useEffect(() => {
    if (editingTask) {
      editForm.reset({
        title: editingTask.title,
        description: editingTask.description ?? "",
        columnId: editingTask.columnId,
      });
    }
  }, [editingTask, editForm]);

  const grouped = useMemo(() => {
    const map: Record<string, TaskDTO[]> = {};
    for (const c of cols) map[c.id] = [];
    for (const t of items) {
      if (!map[t.columnId]) map[t.columnId] = [];
      map[t.columnId].push(t);
    }
    // keep stable order by position then title
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.title.localeCompare(b.title));
    }
    return map;
  }, [cols, items]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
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
    if (!over) return;

    const fromColumnId = findContainerId(String(active.id));
    const toColumnId = findContainerId(String(over.id));
    if (!fromColumnId || !toColumnId) return;

    if (fromColumnId === toColumnId) {
      const list = grouped[fromColumnId] ?? [];
      const oldIndex = list.findIndex((t) => t.id === active.id);
      const overIndex = list.findIndex((t) => t.id === over.id);
      if (oldIndex < 0 || overIndex < 0 || oldIndex === overIndex) return;

      const newOrder = arrayMove(list, oldIndex, overIndex);
      const newItems = items.map((t) => (t.columnId === fromColumnId ? newOrder.find((x) => x.id === t.id) ?? t : t));
      newOrder.forEach((t, i) => {
        const idx = newItems.findIndex((z) => z.id === t.id);
        if (idx >= 0) newItems[idx] = { ...newItems[idx], position: i };
      });
      setItems(newItems);
      persistMove(String(active.id), toColumnId, overIndex);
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
      <div className="flex items-center justify-between p-4 sm:p-6 pb-2 bg-background border-b">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{boardName}</h1>
          <div className="mt-2 flex flex-wrap gap-3 text-xs">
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
          </div>
        </div>
        <Button
          variant="default"
          size="sm"
          onClick={() => setOpenCreate(true)}
          className="shadow-sm hover:shadow-md transition-shadow"
        >
          <svg className="w-4 h-4 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          Add Task
        </Button>
      </div>

      {/* Columns */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={(e) => setActiveId(String(e.active.id))}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-5 p-4 sm:p-6 pt-4 overflow-hidden">
          {cols.map((c, index) => {
            const list = grouped[c.id] ?? [];
            // Color coding based on column position (common kanban pattern)
            const columnColors = [
              { bg: 'bg-slate-50 dark:bg-slate-900/50', border: 'border-slate-200 dark:border-slate-800', accent: 'bg-slate-500' },
              { bg: 'bg-blue-50 dark:bg-blue-950/30', border: 'border-blue-200 dark:border-blue-900', accent: 'bg-blue-500' },
              { bg: 'bg-emerald-50 dark:bg-emerald-950/30', border: 'border-emerald-200 dark:border-emerald-900', accent: 'bg-emerald-500' },
            ];
            const colorScheme = columnColors[index % columnColors.length];

            return (
              <div
                key={c.id}
                className={`
                  min-w-72 flex flex-col h-full rounded-xl border-2
                  ${colorScheme.bg} ${colorScheme.border}
                  transition-colors duration-200
                `}
              >
                {/* Column Header */}
                <div className="p-3 pb-2 flex-shrink-0">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${colorScheme.accent}`} />
                      <h3 className="font-semibold text-sm tracking-tight">{c.name}</h3>
                    </div>
                    <Badge
                      variant="secondary"
                      className="h-5 min-w-[20px] justify-center text-xs font-medium"
                    >
                      {list.length}
                    </Badge>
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
                        <TaskCard key={t.id} id={t.id} title={t.title} onClick={() => setEditingTask(t)} />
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
                  }),
                });
                const data = await res.json();
                if (!res.ok || !data.ok) throw new Error(data.error || "Failed to create task");
                const task = data.task as TaskDTO;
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
            <DialogTitle>Edit Task</DialogTitle>
          </DialogHeader>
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
                  }),
                });
                const data = await res.json();
                if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update task");

                setItems((prev) => prev.map((t) => (t.id === editingTask.id ? { ...t, title: values.title, description: values.description || null, columnId: values.columnId } : t)));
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
        </DialogContent>
      </Dialog>
    </div>
  );
}

