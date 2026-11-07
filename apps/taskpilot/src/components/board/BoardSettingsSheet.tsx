"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button"
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  TASK_ADD_MODE_UI,
  TASK_ADD_MODE_VALUES,
  normalizeTaskAddMode,
  type TaskAddMode,
} from "@/lib/board-task-add-mode";
import { cn } from "@/lib/utils";
import { AlertTriangle, Copy, GitBranch, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type SheetColumn = { id: string; name: string; position: number; quickAddEnabled: boolean };
type Transition = { fromColumnId: string; toColumnId: string };

export type BoardSettingsTab = "task-creation" | "move-rules";

export type BoardSettingsSaveResult = {
  taskAddMode: TaskAddMode;
  columnQuickAdd: Record<string, boolean>;
};

export default function BoardSettingsSheet({
  open,
  onOpenChange,
  boardId,
  boardName,
  initialTaskAddMode,
  defaultTab = "task-creation",
  onDuplicateBoard,
  onClose,
  onSave,
  onBoardNameChange,
  onBoardDeleted,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly boardId: string;
  readonly boardName: string;
  readonly initialTaskAddMode: TaskAddMode;
  readonly defaultTab?: BoardSettingsTab;
  /** Opens duplicate-board dialog (parent owns `DuplicateBoardDialog`). */
  readonly onDuplicateBoard?: () => void;
  /** Called when the sheet finishes closing (after any save). Use to refresh server props. */
  readonly onClose?: () => void;
  /** Called immediately after a successful save with the new values. Use to update local state. */
  readonly onSave?: (result: BoardSettingsSaveResult) => void;
  /** Called after the board name is renamed (immediate save, not part of workflow draft). */
  readonly onBoardNameChange?: (name: string) => void;
  /** Called after the board is deleted. Parent should navigate away. */
  readonly onBoardDeleted?: (redirectBoardId: string | null) => void;
}) {
  const [tab, setTab] = useState<BoardSettingsTab>(defaultTab);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nameDraft, setNameDraft] = useState(boardName);
  const [savingName, setSavingName] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);

  // Server state (what's persisted)
  const [serverTaskAddMode, setServerTaskAddMode] = useState<TaskAddMode>(initialTaskAddMode);
  const [serverColumns, setServerColumns] = useState<SheetColumn[]>([]);
  const [serverTransitions, setServerTransitions] = useState<Transition[]>([]);

  // Local draft state (what the user is editing)
  const [taskAddMode, setTaskAddMode] = useState<TaskAddMode>(initialTaskAddMode);
  const [columns, setColumns] = useState<SheetColumn[]>([]);
  const [transitions, setTransitions] = useState<Transition[]>([]);

  // Sync drafts with props during render (instead of effects). `open: false` initially so a sheet
  // mounted already-open still initialises and starts loading.
  const [syncedFor, setSyncedFor] = useState({
    open: false,
    boardId,
    boardName,
    defaultTab,
    initialTaskAddMode,
  });
  if (
    syncedFor.open !== open ||
    syncedFor.boardId !== boardId ||
    syncedFor.boardName !== boardName ||
    syncedFor.defaultTab !== defaultTab ||
    syncedFor.initialTaskAddMode !== initialTaskAddMode
  ) {
    setSyncedFor({ open, boardId, boardName, defaultTab, initialTaskAddMode });
    if (syncedFor.initialTaskAddMode !== initialTaskAddMode) {
      setServerTaskAddMode(initialTaskAddMode);
      setTaskAddMode(initialTaskAddMode);
    }
    if (syncedFor.boardName !== boardName) setNameDraft(boardName);
    if (open && (syncedFor.open !== open || syncedFor.defaultTab !== defaultTab || syncedFor.boardName !== boardName)) {
      setTab(defaultTab);
      setNameDraft(boardName);
    }
    // Workflow (re)loads when the sheet opens or the board changes while open (effect below).
    if (open && (syncedFor.open !== open || syncedFor.boardId !== boardId)) setLoading(true);
  }

  const saveBoardName = async () => {
    const name = nameDraft.trim();
    if (!name || name === boardName) {
      setNameDraft(boardName);
      return;
    }
    try {
      setSavingName(true);
      const res = await fetch(`/api/boards/${boardId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to rename board");
      const nextName = data.board?.name ?? name;
      setNameDraft(nextName);
      onBoardNameChange?.(nextName);
      toast.success("Board renamed");
    } catch (e) {
      setNameDraft(boardName);
      toast.error(e instanceof Error ? e.message : "Failed to rename board");
    } finally {
      setSavingName(false);
    }
  };

  const handleDeleteBoard = async () => {
    if (deleting || deleteConfirmName.trim() !== boardName) return;
    try {
      setDeleting(true);
      const res = await fetch(`/api/boards/${boardId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to delete board");
      setDeleteConfirmOpen(false);
      setDeleteConfirmName("");
      onOpenChange(false);
      toast.success("Board deleted");
      onBoardDeleted?.(data.redirectBoardId ?? null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to delete board");
    } finally {
      setDeleting(false);
    }
  };

  const fetchWorkflow = useCallback(async () => {
    try {
      const res = await fetch(`/api/boards/${boardId}/workflow`);
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to fetch");

      let cols: SheetColumn[] = (data.workflow?.columns ?? []).map(
        (c: { id: string; name: string; position: number; quickAddEnabled?: boolean }) => ({
          id: c.id,
          name: c.name,
          position: c.position,
          quickAddEnabled: c.quickAddEnabled !== false,
        })
      );
      const trans = data.workflow?.transitions ?? [];

      if (cols.length === 0) {
        const colsRes = await fetch(`/api/boards/${boardId}/columns`);
        const colsData = await colsRes.json();
        if (colsRes.ok && colsData.ok && Array.isArray(colsData.columns)) {
          cols = colsData.columns.map(
            (c: { id: string; name: string; position: number; quickAddEnabled?: boolean }) => ({
              id: c.id,
              name: c.name,
              position: c.position,
              quickAddEnabled: c.quickAddEnabled !== false,
            })
          );
        }
      }

      setServerColumns(cols);
      setServerTransitions(trans);
      setColumns(cols);
      setTransitions(trans);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load settings");
      setServerColumns([]);
      setServerTransitions([]);
      setColumns([]);
      setTransitions([]);
    }
  }, [boardId]);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      try {
        await fetchWorkflow();
      } finally {
        setLoading(false);
      }
    })();
  }, [open, fetchWorkflow]);

  const isDirty = (() => {
    if (taskAddMode !== serverTaskAddMode) return true;
    if (columns.some((c) => {
      const sc = serverColumns.find((s) => s.id === c.id);
      return sc && sc.quickAddEnabled !== c.quickAddEnabled;
    })) return true;
    if (transitions.length !== serverTransitions.length) return true;
    const transSet = new Set(serverTransitions.map((t) => `${t.fromColumnId}:${t.toColumnId}`));
    if (transitions.some((t) => !transSet.has(`${t.fromColumnId}:${t.toColumnId}`))) return true;
    return false;
  })();

  const handleDiscard = () => {
    setTaskAddMode(serverTaskAddMode);
    setColumns(serverColumns);
    setTransitions(serverTransitions);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const promises: Promise<void>[] = [];

      if (taskAddMode !== serverTaskAddMode) {
        promises.push(
          fetch(`/api/boards/${boardId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ taskAddMode }),
          }).then(async (res) => {
            const data = await res.json();
            if (!res.ok || !data.ok) throw new Error(data.error || "Failed to save task mode");
            setServerTaskAddMode(normalizeTaskAddMode(data.board?.taskAddMode ?? taskAddMode));
            setTaskAddMode(normalizeTaskAddMode(data.board?.taskAddMode ?? taskAddMode));
          })
        );
      }

      const changedColumns = columns.filter((c) => {
        const sc = serverColumns.find((s) => s.id === c.id);
        return sc && sc.quickAddEnabled !== c.quickAddEnabled;
      });
      for (const col of changedColumns) {
        promises.push(
          fetch(`/api/boards/${boardId}/columns/${col.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ quickAddEnabled: col.quickAddEnabled }),
          }).then(async (res) => {
            const data = await res.json();
            if (!res.ok || !data.ok) throw new Error(data.error || `Failed to save column ${col.name}`);
          })
        );
      }

      const transChanged = (() => {
        if (transitions.length !== serverTransitions.length) return true;
        const transSet = new Set(serverTransitions.map((t) => `${t.fromColumnId}:${t.toColumnId}`));
        return transitions.some((t) => !transSet.has(`${t.fromColumnId}:${t.toColumnId}`));
      })();

      if (transChanged) {
        promises.push(
          fetch(`/api/boards/${boardId}/workflow`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ transitions }),
          }).then(async (res) => {
            const data = await res.json();
            if (!res.ok || !data.ok) throw new Error(data.error || "Failed to save move rules");
          })
        );
      }

      await Promise.all(promises);
      toast.success("Board settings saved");

      const quickAddMap: Record<string, boolean> = {};
      for (const c of columns) {
        quickAddMap[c.id] = c.quickAddEnabled;
      }
      onSave?.({ taskAddMode, columnQuickAdd: quickAddMap });

      await fetchWorkflow();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      onClose?.();
    }
  };

  const isTransitionEnabled = (fromId: string, toId: string) => {
    if (fromId === toId) return false;
    return transitions.some((t) => t.fromColumnId === fromId && t.toColumnId === toId);
  };

  const toggleTransition = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    setTransitions((prev) => {
      const exists = prev.some((t) => t.fromColumnId === fromId && t.toColumnId === toId);
      if (exists) {
        return prev.filter((t) => !(t.fromColumnId === fromId && t.toColumnId === toId));
      }
      return [...prev, { fromColumnId: fromId, toColumnId: toId }];
    });
  };

  const allowAll = () => {
    const all: Transition[] = [];
    for (const from of columns) {
      for (const to of columns) {
        if (from.id !== to.id) all.push({ fromColumnId: from.id, toColumnId: to.id });
      }
    }
    setTransitions(all);
  };

  const clearAll = () => {
    setTransitions([]);
  };

  const sortedColumns = [...columns].sort((a, b) => a.position - b.position);

  return (
    <>
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side="right"
        className={cn(
          "flex h-full w-full flex-col gap-0 border-l p-0 sm:max-w-lg",
          "[&>button]:top-3.5"
        )}
      >
        <SheetHeader className="space-y-1 border-b px-4 py-4 text-left">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <SheetTitle>Board settings</SheetTitle>
              <div className="space-y-1.5 pt-1">
                <label htmlFor="board-settings-name" className="text-xs font-medium text-muted-foreground">
                  Board name
                </label>
                <Input
                  id="board-settings-name"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onBlur={() => {
                    void saveBoardName();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      (e.target as HTMLInputElement).blur();
                    }
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setNameDraft(boardName);
                      (e.target as HTMLInputElement).blur();
                    }
                  }}
                  disabled={savingName}
                  maxLength={100}
                  placeholder="Board name"
                  className="h-9"
                />
              </div>
            </div>
            {onDuplicateBoard ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 gap-1.5"
                onClick={() => onDuplicateBoard()}
              >
                <Copy className="h-3.5 w-3.5" />
                Duplicate
              </Button>
            ) : null}
          </div>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col px-4 py-3">
          {loading ? (
            <div className="flex flex-1 items-center justify-center py-12">
              <LoadingSpinner size="lg" className="h-8 w-8 text-muted-foreground" />
            </div>
          ) : (
            <Tabs
              value={tab}
              onValueChange={(v) => setTab(v as BoardSettingsTab)}
              className="flex min-h-0 flex-1 flex-col gap-3"
            >
              <TabsList className="grid w-full shrink-0 grid-cols-2">
                <TabsTrigger value="task-creation">Task creation</TabsTrigger>
                <TabsTrigger value="move-rules">Move rules</TabsTrigger>
              </TabsList>

              <TabsContent
                value="task-creation"
                className="mt-0 min-h-0 flex-1 overflow-y-auto pr-1 data-[state=inactive]:hidden"
              >
                <div className="space-y-6 pb-4">
                  <div className="space-y-3">
                    <p className="text-sm font-medium">How people add tasks</p>
                    <RadioGroup
                      value={taskAddMode}
                      onValueChange={(v) => {
                        if ((TASK_ADD_MODE_VALUES as readonly string[]).includes(v)) {
                          setTaskAddMode(v as TaskAddMode);
                        }
                      }}
                      className="gap-3"
                      aria-label="Task creation mode"
                    >
                      {TASK_ADD_MODE_VALUES.map((m) => {
                        const ui = TASK_ADD_MODE_UI[m];
                        return (
                          <label
                            key={m}
                            className={cn(
                              "flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors",
                              taskAddMode === m ? "border-primary/50 bg-primary/5" : "hover:bg-muted/50"
                            )}
                          >
                            <RadioGroupItem value={m} id={`task-mode-${m}`} className="mt-0.5" />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="text-sm font-medium leading-snug">{ui.title}</div>
                              <p className="text-xs text-muted-foreground leading-relaxed">
                                {ui.description}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </RadioGroup>
                  </div>

                  <div className="space-y-3 border-t pt-4">
                    <p className="text-sm font-medium">Quick add in columns</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Choose which columns show the add row at the bottom. Drag-and-drop and header
                      &quot;Add task&quot; still work for every column.
                    </p>
                    {taskAddMode === "none" ? (
                      <p className="text-sm text-muted-foreground">
                        Turn on task creation above to configure column quick add.
                      </p>
                    ) : sortedColumns.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No columns yet.</p>
                    ) : (
                      <ul className="space-y-2.5">
                        {sortedColumns.map((col) => (
                          <li key={col.id} className="flex items-center gap-3">
                            <Checkbox
                              id={`sheet-qa-${col.id}`}
                              checked={col.quickAddEnabled}
                              onCheckedChange={(v) => {
                                if (v === "indeterminate") return;
                                setColumns((prev) =>
                                  prev.map((c) =>
                                    c.id === col.id ? { ...c, quickAddEnabled: v === true } : c
                                  )
                                );
                              }}
                            />
                            <span
                              className="size-2 shrink-0 rounded-full bg-muted-foreground/40"
                              aria-hidden
                            />
                            <label
                              htmlFor={`sheet-qa-${col.id}`}
                              className="cursor-pointer text-sm leading-none"
                            >
                              {col.name}
                            </label>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent
                value="move-rules"
                className="mt-0 min-h-0 flex-1 overflow-y-auto pr-1 data-[state=inactive]:hidden"
              >
                <div className="space-y-4 pb-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-medium">Allowed moves</p>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Leave all unchecked to allow every move. When any box is checked, only
                          checked paths are allowed.
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button variant="outline" size="sm" type="button" onClick={allowAll}>
                        Allow all
                      </Button>
                      <Button variant="outline" size="sm" type="button" onClick={clearAll}>
                        Clear all
                      </Button>
                    </div>
                  </div>

                  {sortedColumns.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No columns yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {sortedColumns.map((col) => (
                        <div
                          key={col.id}
                          className="rounded-lg border bg-muted/20 p-3 text-sm"
                        >
                          <div className="mb-2 font-medium text-foreground">
                            From <span className="text-primary">{col.name}</span> →
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-2">
                            {sortedColumns
                              .filter((c) => c.id !== col.id)
                              .map((target) => (
                                <label
                                  key={target.id}
                                  className="flex cursor-pointer items-center gap-2 text-sm"
                                >
                                  <Checkbox
                                    checked={isTransitionEnabled(col.id, target.id)}
                                    onCheckedChange={() => toggleTransition(col.id, target.id)}
                                  />
                                  <span>{target.name}</span>
                                </label>
                              ))}
                            {sortedColumns.filter((c) => c.id !== col.id).length === 0 ? (
                              <span className="text-muted-foreground">(No other columns)</span>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          )}

          {!loading ? (
            <div className="mt-4 shrink-0 space-y-3 border-t pt-4">
              <div className="space-y-1">
                <p className="text-sm font-medium text-destructive">Danger zone</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Deleting this board permanently removes its columns, tasks, and related data.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="w-full justify-start gap-2 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setDeleteConfirmOpen(true)}
                disabled={saving || savingName || deleting}
              >
                <Trash2 className="h-4 w-4" />
                Delete board
              </Button>
            </div>
          ) : null}
        </div>

        {/* Sticky save footer */}
        {!loading && (
          <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={handleDiscard}
              disabled={saving || !isDirty}
              className="text-muted-foreground"
            >
              Discard changes
            </Button>
            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={!isDirty}
              loading={saving}
              loadingText="Saving…"
            >
              Save settings
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>

    <Dialog
      open={deleteConfirmOpen}
      onOpenChange={(next) => {
        if (deleting) return;
        setDeleteConfirmOpen(next);
        if (!next) setDeleteConfirmName("");
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10">
              <AlertTriangle className="h-5 w-5 text-destructive" />
            </div>
            <DialogTitle>Delete board</DialogTitle>
          </div>
          <DialogDescription className="pt-2">
            This permanently removes all columns and tasks on this board. This cannot be undone.
            Type <span className="font-medium text-foreground">{boardName}</span> to confirm.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-1">
          <label htmlFor="delete-board-confirm-name" className="text-xs font-medium text-muted-foreground">
            Board name
          </label>
          <Input
            id="delete-board-confirm-name"
            value={deleteConfirmName}
            onChange={(e) => setDeleteConfirmName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && deleteConfirmName.trim() === boardName && !deleting) {
                e.preventDefault();
                void handleDeleteBoard();
              }
            }}
            placeholder={boardName}
            disabled={deleting}
            autoComplete="off"
            autoFocus
          />
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            onClick={() => {
              setDeleteConfirmOpen(false);
              setDeleteConfirmName("");
            }}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => void handleDeleteBoard()}
            loading={deleting}
            loadingText="Deleting…"
            disabled={deleting || deleteConfirmName.trim() !== boardName}
          >
            Delete board
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
