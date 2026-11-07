"use client";

import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { API } from "@/lib/api-paths";
import { cn } from "@/lib/utils";

export type RelocateBoardOption = {
  id: string;
  name: string;
  todoColumn: { id: string; name: string } | null;
  doneColumn: { id: string; name: string } | null;
};

export function RelocateCompletedTaskDialog({
  open,
  onOpenChange,
  taskTitle,
  currentBoardId,
  boards,
  boardsLoading,
  submitting,
  onStay,
  onMove,
  onSkipFutureChange,
  skipFuture,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly taskTitle: string;
  readonly currentBoardId: string;
  readonly boards: RelocateBoardOption[];
  readonly boardsLoading: boolean;
  readonly submitting: boolean;
  readonly onStay: () => void;
  readonly onMove: (targetBoardId: string, toColumnId: string) => void;
  readonly skipFuture: boolean;
  readonly onSkipFutureChange: (next: boolean) => void;
}) {
  const options = useMemo(
    () => boards.filter((b) => b.id !== currentBoardId),
    [boards, currentBoardId]
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Keep the selection valid during render: cleared while closed, else the current pick or the first option.
  const validSelectedId = !open
    ? null
    : selectedId && options.some((o) => o.id === selectedId)
      ? selectedId
      : (options[0]?.id ?? null);
  if (validSelectedId !== selectedId) setSelectedId(validSelectedId);

  const selected = options.find((o) => o.id === selectedId) ?? null;
  const canMove = Boolean(selected?.todoColumn) && !submitting;
  const title = taskTitle.trim() || "This task";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="z-[70]"
        className="z-[70] flex max-h-[min(90vh,36rem)] flex-col gap-4 overflow-hidden sm:max-w-md"
      >
        <DialogHeader className="shrink-0 pr-6">
          <DialogTitle>Move completed task?</DialogTitle>
          <DialogDescription>
            “{title}” will start in To Do on the board you choose.
          </DialogDescription>
        </DialogHeader>
        {boardsLoading ? (
          <p className="text-sm text-muted-foreground">Loading boards…</p>
        ) : options.length === 0 ? (
          <p className="text-sm text-muted-foreground">No other boards in this workspace.</p>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <Command
              className="h-auto min-h-0 flex-1 overflow-hidden rounded-md border bg-background"
              onKeyDown={(e) => {
                if (e.key !== "Enter" || submitting) return;
                const sel = options.find((o) => o.id === selectedId);
                if (!sel?.todoColumn) return;
                e.preventDefault();
                onMove(sel.id, sel.todoColumn.id);
              }}
            >
              <CommandInput placeholder="Search boards…" />
              <CommandList className="max-h-48">
                <CommandEmpty>No board found.</CommandEmpty>
                <CommandGroup>
                  {options.map((board) => {
                    const isChosen = selectedId === board.id;
                    return (
                      <CommandItem
                        key={board.id}
                        value={`${board.name} ${board.id}`}
                        onSelect={() => setSelectedId(board.id)}
                        className={cn(isChosen && "bg-muted")}
                      >
                        <span className="min-w-0 flex-1 truncate">{board.name}</span>
                        <Check
                          className={cn(
                            "size-4 shrink-0",
                            isChosen ? "opacity-100" : "opacity-0"
                          )}
                          aria-hidden
                        />
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
            <p
              className={cn(
                "shrink-0 text-xs leading-relaxed",
                selected?.todoColumn ? "text-muted-foreground" : "text-destructive"
              )}
            >
              {selected?.todoColumn
                ? `Will be placed in ${selected.name} → ${selected.todoColumn.name}.`
                : selected
                  ? "This board needs a To Do column so incoming tasks have a place to start."
                  : null}
            </p>
            <div className="flex shrink-0 items-start gap-2">
              <Checkbox
                id="skip-handoff"
                className="mt-0.5"
                checked={skipFuture}
                onCheckedChange={(v) => onSkipFutureChange(v === true)}
              />
              <Label htmlFor="skip-handoff" className="text-xs font-normal leading-snug text-muted-foreground">
                Don&apos;t ask when completing on this board
              </Label>
            </div>
          </div>
        )}
        <DialogFooter className="shrink-0 flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onStay} disabled={submitting}>
            Stay on this board
          </Button>
          <Button
            type="button"
            disabled={!canMove}
            onClick={() => {
              if (!selected?.todoColumn) return;
              onMove(selected.id, selected.todoColumn.id);
            }}
          >
            {submitting ? "Moving…" : "Move"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export async function fetchWorkspaceBoards(): Promise<RelocateBoardOption[]> {
  const res = await fetch(API.BOARDS);
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load boards");
  return (data.boards ?? []) as RelocateBoardOption[];
}
