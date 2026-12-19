"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { DroppableColumn } from "@/components/board/DroppableColumn";
import { TaskCard } from "@/components/board/TaskCard";
import type { ColumnDTO, TaskCustomerDTO, TaskDTO } from "@/components/board/board-types";
import {
  BOARD_SORT_KINDS,
  BOARD_SORT_LABELS,
  type BoardSortKind,
} from "@/lib/board-task-sort";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Check, CheckSquare, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { SortableContext } from "@dnd-kit/sortable";
import type { TaskAddMode } from "@/lib/board-task-add-mode";

type BoardColumnProps = {
  column: ColumnDTO;
  tasks: TaskDTO[];
  columnSort: BoardSortKind;
  readOnly: boolean;
  localTaskAddMode: TaskAddMode;
  isDeleting: boolean;
  deletingColumnId: string | null;
  quickAddValue: string;
  quickAddBusy: boolean;
  activeId: string | null;
  sourceColumnId: string | null;
  sourceColumnName?: string;
  canMoveTo: (from: string, to: string) => boolean;
  persistingMoveTaskId: string | null;
  onOpenTask: (task: TaskDTO) => void;
  isTaskExpanded: (taskId: string) => boolean;
  onToggleTaskExpanded: (taskId: string) => void;
  onSortChange: (kind: BoardSortKind) => void;
  onRename: () => void;
  onDelete: () => void;
  deleteDisabled?: boolean;
  deleteDisabledReason?: string;
  onQuickAddChange: (value: string) => void;
  onQuickAddSubmit: () => void;
  onOpenFullForm: () => void;
  quickAddInputRef: (el: HTMLInputElement | null) => void;
  tourAnchor?: boolean;
  /** True when the board has no tasks yet (simplified empty UX). */
  boardIsEmpty?: boolean;
  /** First column — shows primary empty-state CTA when the board is empty. */
  isPrimaryColumn?: boolean;
  onCreateFirstTask?: () => void;
  /** When true, empty board copy reflects assignee-scoped visibility. */
  restrictedToAssigned?: boolean;
  /**
   * Read-only boards only (a collaborator's projection): show the column menu with sorting
   * alone — no rename or delete.
   */
  sortOnlyMenu?: boolean;
  /**
   * Read-only boards only: cards may still be dragged to another column (a status change the
   * server checks). Nothing else becomes editable.
   */
  allowStatusDrag?: boolean;
  /** Opens the quick credentials modal for a task card's customer(s). */
  onOpenCustomerCredentials?: (
    customers: TaskCustomerDTO[],
    initialCustomerId: string,
    taskTitle?: string
  ) => void;
};

export function BoardColumn({
  column: c,
  tasks: list,
  columnSort,
  readOnly,
  localTaskAddMode,
  isDeleting,
  deletingColumnId,
  quickAddValue,
  quickAddBusy,
  activeId,
  sourceColumnId,
  sourceColumnName,
  canMoveTo,
  persistingMoveTaskId,
  onOpenTask,
  isTaskExpanded,
  onToggleTaskExpanded,
  onSortChange,
  onRename,
  onDelete,
  deleteDisabled = false,
  deleteDisabledReason,
  onQuickAddChange,
  onQuickAddSubmit,
  onOpenFullForm,
  quickAddInputRef,
  tourAnchor = false,
  boardIsEmpty = false,
  isPrimaryColumn = false,
  onCreateFirstTask,
  restrictedToAssigned = false,
  sortOnlyMenu = false,
  allowStatusDrag = false,
  onOpenCustomerCredentials,
}: BoardColumnProps) {
  const showQuickAddFooter =
    !readOnly &&
    localTaskAddMode !== "none" &&
    c.quickAddEnabled !== false &&
    (!boardIsEmpty || isPrimaryColumn);
  const sortBlocksDrag = columnSort !== "manual";

  return (
    <div
      className="relative flex h-full min-h-0 w-72 min-w-72 shrink-0 flex-col rounded-lg border border-border bg-muted/50 transition-colors duration-200 lg:w-80 lg:min-w-80"
      {...(tourAnchor ? { "data-tour": "board-columns" } : {})}
    >
      {isDeleting && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-lg bg-background/80 backdrop-blur-sm">
          <LoadingSpinner size="lg" />
          <span className="text-sm font-medium text-muted-foreground">Deleting column...</span>
        </div>
      )}
      <div className="flex-shrink-0 px-2.5 pb-1.5 pt-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="truncate text-sm font-medium tracking-tight text-foreground">
              {c.name}
            </h3>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Badge
              variant="secondary"
              className="h-5 min-w-[20px] justify-center bg-muted px-1.5 text-[11px] font-normal text-muted-foreground"
            >
              {list.length}
            </Badge>
            {(!readOnly || sortOnlyMenu) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    disabled={isDeleting}
                    aria-label={readOnly ? `${c.name} sort options` : `${c.name} column options`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-[min(24rem,70vh)] overflow-y-auto">
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>Sort by…</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="max-h-[min(20rem,60vh)] overflow-y-auto">
                      <DropdownMenuRadioGroup
                        value={columnSort}
                        onValueChange={(v) => {
                          if ((BOARD_SORT_KINDS as readonly string[]).includes(v)) {
                            onSortChange(v as BoardSortKind);
                          }
                        }}
                      >
                        {BOARD_SORT_KINDS.map((k) => (
                          <DropdownMenuRadioItem key={k} value={k} className="text-xs">
                            {BOARD_SORT_LABELS[k]}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  {readOnly ? null : (
                  <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={onRename}>
                    <Pencil className="h-4 w-4" />
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={deletingColumnId !== null || deleteDisabled}
                    title={deleteDisabled ? deleteDisabledReason : undefined}
                    onClick={onDelete}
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
                  {deleteDisabled && deleteDisabledReason ? (
                    <p className="px-2 pb-1.5 text-[10px] leading-snug text-muted-foreground">
                      {deleteDisabledReason}
                    </p>
                  ) : null}
                  </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
        {sortBlocksDrag && (!readOnly || allowStatusDrag) ? (
          <div className="mt-2 flex flex-wrap items-center gap-1 rounded-md border border-border bg-muted/80 px-2 py-1.5 text-[10px] text-muted-foreground">
            <span>Sorted by {BOARD_SORT_LABELS[columnSort]} — drag disabled.</span>
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 text-[10px] font-medium text-foreground underline"
              onClick={() => onSortChange("manual")}
            >
              Use manual order
            </Button>
          </div>
        ) : null}
      </div>

      <DroppableColumn
        id={c.id}
        isDropDisabled={
          !readOnly && !!activeId && !!sourceColumnId && !canMoveTo(sourceColumnId, c.id)
        }
        sourceColumnName={sourceColumnName}
        targetColumnName={c.name}
        footerClassName="bg-muted/50"
        footer={
          showQuickAddFooter ? (
            <div
              className={`flex min-w-0 items-center gap-1.5 ${
                localTaskAddMode === "dialog_only" ? "justify-end" : ""
              }`}
            >
              {localTaskAddMode === "inline_and_dialog" ? (
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <Input
                    ref={quickAddInputRef}
                    placeholder="Task title — Enter or Add"
                    value={quickAddValue}
                    disabled={quickAddBusy}
                    onChange={(e) => onQuickAddChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        onQuickAddSubmit();
                      }
                      if (e.key === "Escape") onQuickAddChange("");
                    }}
                    className="h-8 min-w-0 flex-1 bg-background text-sm"
                    aria-label={`Add task to ${c.name}`}
                  />
                  {quickAddBusy ? <LoadingSpinner size="sm" className="shrink-0" /> : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    title="Add task"
                    aria-label={`Add task with title to ${c.name}`}
                    disabled={quickAddBusy}
                    onClick={onQuickAddSubmit}
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                </div>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={`h-8 shrink-0 gap-1 text-muted-foreground hover:text-foreground ${
                  localTaskAddMode === "dialog_only" ? "px-2.5" : "w-8 px-0"
                }`}
                title="Open full task form"
                aria-label={`Open full task form for ${c.name}`}
                onClick={onOpenFullForm}
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span
                  className={
                    localTaskAddMode === "dialog_only"
                      ? "text-xs font-medium"
                      : "sr-only"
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
            boardIsEmpty &&
              isPrimaryColumn &&
              (restrictedToAssigned || !readOnly) ? (
              <div className="rounded-md border border-dashed border-border/60 bg-card/60 p-5 text-center">
                {restrictedToAssigned ? (
                  <div className="flex flex-col items-center py-2 text-center">
                    <CheckSquare className="mb-2.5 h-7 w-7 text-muted-foreground/50" />
                    <p className="text-sm font-medium text-foreground">
                      No tasks assigned yet
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground max-w-xs">
                      When a task in this workspace is assigned to you, it will appear here on your board.
                    </p>
                  </div>
                ) : (
                  <>
                    <p className="text-sm font-medium text-foreground">No tasks on this board yet</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Type a title below or open the full form to create your first task.
                    </p>
                    {localTaskAddMode !== "none" && onCreateFirstTask ? (
                      <Button type="button" size="sm" className="mt-4" onClick={onCreateFirstTask}>
                        <Plus className="mr-1.5 h-4 w-4" />
                        Create first task
                      </Button>
                    ) : null}
                  </>
                )}
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-border/60 p-3 text-center">
                <p className="text-xs text-muted-foreground">No tasks</p>
                {!readOnly && localTaskAddMode !== "none" ? (
                  <p className="mt-1 text-xs text-muted-foreground/70">
                    {c.quickAddEnabled === false
                      ? sortBlocksDrag
                        ? "Add tasks when using manual order"
                        : "Add a task below"
                      : "Add one below or use full form"}
                  </p>
                ) : null}
              </div>
            )
          ) : (
            list.map((t, taskIndex) => (
              <TaskCard
                key={t.id}
                task={t}
                onClick={() => onOpenTask(t)}
                dragDisabled={(readOnly && !allowStatusDrag) || sortBlocksDrag}
                isMoveSaving={persistingMoveTaskId === t.id}
                expanded={isTaskExpanded(t.id)}
                onToggleExpanded={() => onToggleTaskExpanded(t.id)}
                dragTourAnchor={tourAnchor && taskIndex === 0 && !sortBlocksDrag && !readOnly}
                onOpenCustomerCredentials={onOpenCustomerCredentials}
              />
            ))
          )}
        </SortableContext>
      </DroppableColumn>
    </div>
  );
}
