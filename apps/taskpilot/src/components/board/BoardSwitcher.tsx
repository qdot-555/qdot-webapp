"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, LayoutGrid, Check, Plus, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";

type Board = { id: string; name: string; createdAt: string };

interface BoardSwitcherProps {
  currentBoardId: string;
  currentBoardName: string;
  /** Opens the duplicate-board dialog (parent owns `DuplicateBoardDialog`). */
  onDuplicateBoard?: () => void;
  canManageWorkflow?: boolean;
  className?: string;
}

export function BoardSwitcher({
  currentBoardId,
  currentBoardName,
  onDuplicateBoard,
  canManageWorkflow = true,
  className,
}: BoardSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [boards, setBoards] = useState<Board[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("My Board");
  const [creating, setCreating] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/boards");
        const data = await res.json();
        if (res.ok && data.ok && Array.isArray(data.boards)) {
          setBoards(data.boards);
        }
      } catch {
        setBoards([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Patch the current board's name in the list when it is renamed (render-time, not an effect).
  const [syncedBoard, setSyncedBoard] = useState({ id: currentBoardId, name: currentBoardName });
  if (syncedBoard.id !== currentBoardId || syncedBoard.name !== currentBoardName) {
    setSyncedBoard({ id: currentBoardId, name: currentBoardName });
    setBoards((prev) =>
      prev.map((b) => (b.id === currentBoardId ? { ...b, name: currentBoardName } : b))
    );
  }

  const handleSelect = (board: Board) => {
    if (board.id === currentBoardId || switchingId) {
      setOpen(false);
      return;
    }
    setSwitchingId(board.id);
    setOpen(false);
    router.push(`/board/${board.id}`);
  };

  async function handleCreate() {
    if (!createName.trim()) return;
    try {
      setCreating(true);
      const res = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: createName.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to create board");
      toast.success("Board created");
      setCreateOpen(false);
      setCreateName("My Board");
      setOpen(false);
      router.push(`/board/${data.board.id}`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(msg || "Error creating board");
    } finally {
      setCreating(false);
    }
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            role="combobox"
            aria-expanded={open}
            aria-label={`Switch board, current: ${currentBoardName}`}
            title={currentBoardName}
            className={cn(
              "h-9 justify-between gap-2 px-3 font-medium",
              "hover:bg-accent/50 data-[state=open]:bg-accent",
              className
            )}
          >
            {loading ? (
              <Skeleton className="h-4 w-32" />
            ) : (
              <>
                <LayoutGrid className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="max-w-[160px] truncate">{currentBoardName}</span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
                    open && "rotate-180"
                  )}
                />
              </>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-0" align="start" sideOffset={8}>
          <div className="p-2">
            <div className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
              Boards
            </div>
            {loading ? (
              <div className="space-y-2 p-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-9 w-full" />
                ))}
              </div>
            ) : boards.length === 0 ? (
              <div className="p-4 text-center">
                <p className="text-sm text-muted-foreground mb-3">No other boards</p>
                {canManageWorkflow && (
                  <Button
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      setOpen(false);
                      setCreateOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4 mr-1.5" />
                    Create your first board
                  </Button>
                )}
              </div>
            ) : (
              <>
                <div className="max-h-[280px] overflow-y-auto">
                  {boards.map((board) => {
                    const isSwitching = switchingId === board.id;
                    return (
                      <button
                        key={board.id}
                        onClick={() => handleSelect(board)}
                        title={board.name}
                        disabled={Boolean(switchingId)}
                        aria-busy={isSwitching}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm",
                          "transition-colors hover:bg-accent focus:bg-accent focus:outline-none",
                          board.id === currentBoardId && "bg-accent",
                          switchingId && !isSwitching && "opacity-50"
                        )}
                      >
                        <LayoutGrid className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="flex-1 truncate font-medium">{board.name}</span>
                        {isSwitching ? (
                          <LoadingSpinner size="sm" className="shrink-0 text-muted-foreground" />
                        ) : board.id === currentBoardId ? (
                          <Check className="h-4 w-4 shrink-0 text-primary" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                {canManageWorkflow && (
                  <div className="mt-2 border-t pt-2 space-y-1">
                    {onDuplicateBoard ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="w-full justify-start text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setOpen(false);
                          onDuplicateBoard();
                        }}
                      >
                        <Copy className="h-4 w-4 mr-2" />
                        Duplicate board
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setOpen(false);
                        setCreateOpen(true);
                      }}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Create board
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </PopoverContent>
      </Popover>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create a new board</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <label htmlFor="board-switcher-name" className="text-sm font-medium">
              Board name
            </label>
            <Input
              id="board-switcher-name"
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder="e.g. Sprint Board"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter" && !creating) handleCreate();
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={!createName.trim()}
              loading={creating}
              loadingText="Creating..."
            >
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default BoardSwitcher;
