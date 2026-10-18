"use client";

import Link from "next/link";
import { ArrowLeft, Building2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ColumnDTO } from "@/components/board/board-types";
import type { ProjectedTaskCard } from "@/lib/tasks/delegated-board";
import { cn } from "@/lib/utils";

interface ProjectedBoardClientProps {
  boardId: string;
  /** Neutral title (the owner's board name stays private). */
  title: string;
  workspaceName?: string;
  columns: ColumnDTO[];
  tasks: ProjectedTaskCard[];
  selectedTaskId?: string | null;
}

const initials = (name: string | null) =>
  (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "?";

/**
 * A collaborator's restricted view of another organization's board: the board's workflow
 * columns with only the tasks delegated to the viewer's organization. Read-only at board level
 * (no adding tasks, columns or settings); a task opens in the task panel, whose status control
 * changes the one canonical task.
 */
export function ProjectedBoardClient({ boardId, title, workspaceName = "Workspace", columns, tasks, selectedTaskId }: ProjectedBoardClientProps) {
  const byColumn = new Map<string, ProjectedTaskCard[]>();
  for (const t of tasks) {
    const list = byColumn.get(t.columnId) ?? [];
    list.push(t);
    byColumn.set(t.columnId, list);
  }

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="delegated-board">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button asChild variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
            <Link href="/dashboard">
              <ArrowLeft className="h-4 w-4" /> Dashboard
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight text-foreground">{title}</h1>
            <p className="truncate text-xs text-muted-foreground">Tasks delegated to {workspaceName}</p>
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-4">
        {columns.map((c) => {
          const list = byColumn.get(c.id) ?? [];
          return (
            <section
              key={c.id}
              className="flex w-72 min-w-72 shrink-0 flex-col rounded-lg border border-border bg-muted/50"
              data-column-name={c.name}
            >
              <div className="flex items-center justify-between px-2.5 pb-1.5 pt-2">
                <h3 className="truncate text-sm font-medium tracking-tight text-foreground">{c.name}</h3>
                <Badge variant="secondary" className="h-5 min-w-[20px] justify-center bg-muted px-1.5 text-[11px] font-normal text-muted-foreground">
                  {list.length}
                </Badge>
              </div>
              <div className="flex flex-col gap-2 px-2 pb-2">
                {list.map((t) => (
                  <Link
                    key={t.id}
                    href={`/collaborations/board/${boardId}?task=${encodeURIComponent(t.id)}`}
                    scroll={false}
                    data-task-id={t.id}
                    className={cn(
                      "block rounded-md border border-border bg-card p-3 text-left shadow-sm transition-colors hover:border-primary/50",
                      selectedTaskId === t.id && "ring-2 ring-primary/40"
                    )}
                  >
                    <p className="text-sm font-medium leading-snug text-foreground">{t.title}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      {t.upstreamName ? (
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3 w-3" aria-hidden />
                          From {t.upstreamName}
                        </span>
                      ) : null}
                      <Badge variant="outline" className="text-[10px] capitalize">
                        {t.priority}
                      </Badge>
                      {t.assignees.length > 0 ? (
                        <span className="flex -space-x-1">
                          {t.assignees.slice(0, 3).map((a) => (
                            <span
                              key={a.userId}
                              title={a.displayName ?? undefined}
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-background bg-muted text-[9px] font-medium text-foreground"
                            >
                              {initials(a.displayName)}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </div>
                  </Link>
                ))}
                {list.length === 0 ? <p className="px-1 py-3 text-center text-xs text-muted-foreground">No tasks</p> : null}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
