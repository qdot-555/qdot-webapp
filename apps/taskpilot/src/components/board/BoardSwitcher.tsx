"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { ChevronDown, LayoutGrid, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";

type Board = { id: string; name: string; createdAt: string };

interface BoardSwitcherProps {
  currentBoardId: string;
  currentBoardName: string;
  className?: string;
}

export function BoardSwitcher({
  currentBoardId,
  currentBoardName,
  className,
}: BoardSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [boards, setBoards] = useState<Board[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    async function fetchBoards() {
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
    }
    fetchBoards();
  }, []);

  const handleSelect = (board: Board) => {
    if (board.id === currentBoardId) {
      setOpen(false);
      return;
    }
    setOpen(false);
    router.push(`/board/${board.id}`);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          role="combobox"
          aria-expanded={open}
          aria-label="Switch board"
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
            <div className="p-4 text-center text-sm text-muted-foreground">
              No boards found
            </div>
          ) : (
            <div className="max-h-[280px] overflow-y-auto">
              {boards.map((board) => (
                <button
                  key={board.id}
                  onClick={() => handleSelect(board)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm",
                    "transition-colors hover:bg-accent focus:bg-accent focus:outline-none",
                    board.id === currentBoardId && "bg-accent"
                  )}
                >
                  <LayoutGrid className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="flex-1 truncate font-medium">{board.name}</span>
                  {board.id === currentBoardId && (
                    <Check className="h-4 w-4 shrink-0 text-primary" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default BoardSwitcher;
