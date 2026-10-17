"use client";

import { useRef } from "react";
import Link from "next/link";
import {
  Copy,
  LayoutList,
  MoreHorizontal,
  Pencil,
  Plus,
  Repeat,
  Rows3,
  Search,
  Settings,
  X,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import BoardSwitcher from "@/components/board/BoardSwitcher";
import { BoardFilterPopover } from "@/components/board/BoardFilterPopover";
import type { Member } from "@/components/board/board-types";
import type { CustomerLite } from "@/lib/customer-lite";
import type { BoardDueFilter } from "@/lib/board-filters";
import type { CardDensity } from "@/lib/board-card-density";
import { cn } from "@/lib/utils";

export type BoardFilterChip = {
  id: string;
  label: string;
  onRemove: () => void;
};

export function BoardToolbar({
  boardId,
  boardName,
  readOnly,
  searchQuery,
  onSearchQueryChange,
  searchInputRef,
  filterAssignee,
  onFilterAssigneeChange,
  filterPriority,
  onFilterPriorityChange,
  filterCustomerId,
  onFilterCustomerIdChange,
  filterDue,
  onFilterDueChange,
  members,
  customers,
  filterChips,
  activeFilterCount,
  filteredCount,
  totalCount,
  onClearAllFilters,
  canManageWorkflow,
  onOpenBoardSettings,
  onRenameBoard,
  onDuplicateBoard,
  onAddTask,
  onAddColumn,
  showAddTask,
  showDevRecurring,
  onRunDevRecurring,
  showKeyboardHints = false,
  showAssigneeFilter = true,
  cardDensity,
  onCardDensityChange,
}: {
  readonly boardId: string;
  readonly boardName: string;
  readonly readOnly: boolean;
  /** When false, hide the assignee filter (e.g. members only see their own tasks). */
  readonly showAssigneeFilter?: boolean;
  readonly searchQuery: string;
  readonly onSearchQueryChange: (q: string) => void;
  readonly searchInputRef?: React.RefObject<HTMLInputElement | null>;
  readonly filterAssignee: string | null;
  readonly onFilterAssigneeChange: (v: string | null) => void;
  readonly filterPriority: string | null;
  readonly onFilterPriorityChange: (v: string | null) => void;
  readonly filterCustomerId: string | null;
  readonly onFilterCustomerIdChange: (v: string | null) => void;
  readonly filterDue: BoardDueFilter;
  readonly onFilterDueChange: (v: BoardDueFilter) => void;
  readonly members: Member[];
  readonly customers: CustomerLite[];
  readonly filterChips: BoardFilterChip[];
  readonly activeFilterCount: number;
  readonly filteredCount: number;
  readonly totalCount: number;
  readonly onClearAllFilters: () => void;
  readonly canManageWorkflow: boolean;
  readonly onOpenBoardSettings: () => void;
  readonly onRenameBoard?: () => void;
  readonly onDuplicateBoard: () => void;
  readonly onAddTask: () => void;
  readonly onAddColumn: () => void;
  readonly showAddTask: boolean;
  readonly showDevRecurring: boolean;
  readonly onRunDevRecurring: () => void;
  readonly showKeyboardHints?: boolean;
  readonly cardDensity?: CardDensity;
  readonly onCardDensityChange?: (density: CardDensity) => void;
}) {
  const internalSearchRef = useRef<HTMLInputElement>(null);
  const searchRef = searchInputRef ?? internalSearchRef;

  return (
    <div className="flex flex-col gap-2 border-b bg-background p-3 pb-2.5 sm:px-5 sm:pt-4 sm:pb-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {readOnly ? (
            <Link
              href="/portal"
              title={boardName}
              className="flex items-center gap-2 text-xl font-bold hover:underline"
            >
              <span className="text-muted-foreground">←</span>
              <span className="truncate">{boardName}</span>
            </Link>
          ) : (
            <BoardSwitcher
              currentBoardId={boardId}
              currentBoardName={boardName}
              onDuplicateBoard={onDuplicateBoard}
              canManageWorkflow={canManageWorkflow}
              className="text-xl font-bold"
            />
          )}
          {showAddTask && !readOnly ? (
            <Button
              variant="default"
              size="sm"
              onClick={onAddTask}
              data-tour="board-add-task"
              className="shrink-0"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Add task
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:min-w-[280px] sm:flex-none">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              placeholder="Search title or description…"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              className={`h-9 w-full pl-8 text-sm sm:min-w-[280px] ${searchQuery ? "pr-8" : ""}`}
              aria-label="Search tasks"
            />
            {searchQuery ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0.5 top-1/2 h-7 w-7 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
                onClick={() => onSearchQueryChange("")}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
          <BoardFilterPopover
            filterAssignee={filterAssignee}
            onFilterAssigneeChange={onFilterAssigneeChange}
            filterPriority={filterPriority}
            onFilterPriorityChange={onFilterPriorityChange}
            filterCustomerId={filterCustomerId}
            onFilterCustomerIdChange={onFilterCustomerIdChange}
            filterDue={filterDue}
            onFilterDueChange={onFilterDueChange}
            members={members}
            customers={customers}
            showAssigneeFilter={showAssigneeFilter && !readOnly}
            activeFilterCount={activeFilterCount}
          />
          {cardDensity && onCardDensityChange ? (
            <div
              role="group"
              aria-label="Card density"
              className="inline-flex h-9 shrink-0 items-center rounded-lg border border-border bg-muted/40 p-0.5"
            >
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-pressed={cardDensity === "compact"}
                    aria-label="Compact cards"
                    onClick={() => onCardDensityChange("compact")}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all",
                      cardDensity === "compact"
                        ? "bg-background text-foreground shadow-sm ring-1 ring-border/60"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Rows3 className="h-3.5 w-3.5" aria-hidden />
                    <span className="hidden sm:inline">Compact</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>Compact cards — scan more tasks</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-pressed={cardDensity === "expanded"}
                    aria-label="Comfortable cards"
                    onClick={() => onCardDensityChange("expanded")}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all",
                      cardDensity === "expanded"
                        ? "bg-background text-foreground shadow-sm ring-1 ring-border/60"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <LayoutList className="h-3.5 w-3.5" aria-hidden />
                    <span className="hidden sm:inline">Comfortable</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>Comfortable cards — show details</TooltipContent>
              </Tooltip>
            </div>
          ) : null}
          {!readOnly ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="h-9 w-9 shrink-0" aria-label="Board menu">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canManageWorkflow && onRenameBoard ? (
                  <DropdownMenuItem onClick={onRenameBoard}>
                    <Pencil className="h-4 w-4" />
                    Rename board
                  </DropdownMenuItem>
                ) : null}
                {canManageWorkflow ? (
                  <DropdownMenuItem onClick={onDuplicateBoard}>
                    <Copy className="h-4 w-4" />
                    Duplicate board
                  </DropdownMenuItem>
                ) : null}
                {canManageWorkflow ? (
                  <DropdownMenuItem onClick={onOpenBoardSettings}>
                    <Settings className="h-4 w-4" />
                    Board settings
                  </DropdownMenuItem>
                ) : null}
                {canManageWorkflow ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem onClick={onAddColumn}>
                  <Plus className="h-4 w-4" />
                  Add column
                </DropdownMenuItem>
                {showDevRecurring ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={onRunDevRecurring}>
                      <Repeat className="h-4 w-4" />
                      Run recurring (dev)
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {showKeyboardHints ? (
        <p className="hidden text-[10px] text-muted-foreground/80 sm:block">
          <span className="sr-only">Keyboard shortcuts: </span>
          Press{" "}
          <kbd className="rounded border border-border/60 bg-muted px-1 py-0.5 font-mono text-[10px]">
            /
          </kbd>{" "}
          to search,{" "}
          <kbd className="rounded border border-border/60 bg-muted px-1 py-0.5 font-mono text-[10px]">
            n
          </kbd>{" "}
          for new task
        </p>
      ) : null}

      {(activeFilterCount > 0 || filteredCount !== totalCount) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {filterChips.map((chip) => (
            <Badge key={chip.id} variant="secondary" className="gap-1 pr-1 font-normal">
              {chip.label}
              <button
                type="button"
                className="ml-0.5 rounded-sm px-1 hover:bg-muted"
                onClick={chip.onRemove}
                aria-label={`Remove filter ${chip.label}`}
              >
                ×
              </button>
            </Badge>
          ))}
          {activeFilterCount > 0 ? (
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs text-muted-foreground"
              onClick={onClearAllFilters}
            >
              Clear all
            </Button>
          ) : null}
          <span className="text-muted-foreground">
            Showing {filteredCount} of {totalCount} tasks
          </span>
        </div>
      )}
    </div>
  );
}
