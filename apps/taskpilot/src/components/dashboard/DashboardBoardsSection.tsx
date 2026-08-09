"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LayoutGrid, Plus, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export interface DashboardBoardItem {
  id: string;
  name: string;
}

interface DashboardBoardsSectionProps {
  boards: DashboardBoardItem[];
}

export default function DashboardBoardsSection({
  boards,
}: DashboardBoardsSectionProps) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [boardName, setBoardName] = useState("My Board");
  const [creating, setCreating] = useState(false);

  async function handleCreate() {
    const name = boardName.trim();
    if (!name) return;
    try {
      setCreating(true);
      const res = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to create board");
      }
      toast.success("Board created");
      setCreateOpen(false);
      router.push(`/board/${data.board.id}`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(msg || "Error creating board");
    } finally {
      setCreating(false);
    }
  }

  if (boards.length === 0) {
    return (
      <section
        aria-labelledby="dashboard-boards-heading"
        className="rounded-xl border border-dashed border-primary/25 bg-card/60 p-6 sm:p-8"
        data-tour="dashboard-boards"
      >
        <div className="mx-auto flex max-w-md flex-col items-center text-center">
          <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
            <LayoutGrid className="h-7 w-7 text-primary" aria-hidden />
          </span>
          <h2
            id="dashboard-boards-heading"
            className="text-lg font-semibold tracking-tight"
          >
            Create your first board
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Boards organize work in columns you can drag and drop — To Do, In
            Progress, Done, and more.
          </p>
          <Button className="mt-6" onClick={() => setCreateOpen(true)}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            New board
          </Button>
        </div>
        <CreateBoardDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          name={boardName}
          onNameChange={setBoardName}
          creating={creating}
          onCreate={handleCreate}
        />
      </section>
    );
  }

  return (
    <section
      aria-labelledby="dashboard-boards-heading"
      data-tour="dashboard-boards"
    >
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="dashboard-boards-heading"
            className="text-base font-semibold tracking-tight"
          >
            Your boards
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Pick up where you left off or start something new.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" aria-hidden />
          New board
        </Button>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        {boards.map((board) => (
          <li key={board.id}>
            <Link
              href={`/board/${board.id}`}
              className={cn(
                "group flex items-center gap-3 rounded-lg border bg-card p-4 shadow-sm transition-colors",
                "hover:border-primary/35 hover:bg-primary/[0.03]"
              )}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <LayoutGrid
                  className="h-5 w-5 text-primary"
                  aria-hidden
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium group-hover:text-primary">
                  {board.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  Open board
                </span>
              </span>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>

      {boards.length >= 6 && (
        <p className="mt-3 text-center text-sm text-muted-foreground">
          <Link href="/board" className="font-medium text-primary hover:underline">
            View all boards
          </Link>
        </p>
      )}

      <CreateBoardDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        name={boardName}
        onNameChange={setBoardName}
        creating={creating}
        onCreate={handleCreate}
      />
    </section>
  );
}

function CreateBoardDialog({
  open,
  onOpenChange,
  name,
  onNameChange,
  creating,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  onNameChange: (name: string) => void;
  creating: boolean;
  onCreate: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create a new board</DialogTitle>
          <DialogDescription>
            Name your board — you can add columns and tasks after it opens.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <label htmlFor="dashboard-board-name" className="text-sm font-medium">
            Board name
          </label>
          <Input
            id="dashboard-board-name"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="e.g. Sprint board"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter" && !creating) onCreate();
            }}
          />
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={creating}
          >
            Cancel
          </Button>
          <Button
            onClick={onCreate}
            disabled={!name.trim()}
            loading={creating}
            loadingText="Creating…"
          >
            Create board
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
