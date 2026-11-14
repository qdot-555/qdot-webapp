"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Handshake, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { PriorityChip } from "@/components/board/task-sheet-ui";
import type { PartnerTask } from "@/lib/tasks/collaboration-partners";
import { collaborationTaskHref } from "@/lib/tasks/collaboration-links";
import { cn } from "@/lib/utils";

interface PartnerCollaborationViewProps {
  partner: { id: string; name: string };
  tasks: PartnerTask[];
  workspaceName?: string;
}

type Tab = "all" | "from_partner" | "to_partner";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "?";

/** Tasks shared between the viewer's organization and one immediate collaboration neighbour. */
export function PartnerCollaborationView({ partner, tasks, workspaceName = "Workspace" }: PartnerCollaborationViewProps) {
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");

  const fromPartner = tasks.filter((t) => t.direction === "from_partner").length;
  const toPartner = tasks.filter((t) => t.direction === "to_partner").length;
  const done = tasks.filter((t) => t.completed).length;
  const relation = fromPartner && toPartner ? "Shared both ways" : fromPartner ? "Shares tasks with us" : "We share tasks with them";

  const tabs: Array<{ id: Tab; label: string; count: number }> = [
    { id: "all", label: "All", count: tasks.length },
    ...(fromPartner ? [{ id: "from_partner" as const, label: "Shared with us", count: fromPartner }] : []),
    ...(toPartner ? [{ id: "to_partner" as const, label: "Shared by us", count: toPartner }] : []),
  ];

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => (tab === "all" || t.direction === tab) && (!q || t.title.toLowerCase().includes(q)));
  }, [tasks, tab, query]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Partner header */}
      <header className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-base font-semibold text-emerald-600 dark:text-emerald-400">
          {initials(partner.name)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <Handshake className="h-3.5 w-3.5" aria-hidden /> Collaborator
          </p>
          <h1 className="truncate text-xl font-semibold tracking-tight text-foreground">{partner.name}</h1>
          <p className="text-sm text-muted-foreground">
            {relation} · directly with {workspaceName}
          </p>
        </div>
        <dl className="flex gap-6 text-center">
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Shared</dt>
            <dd className="text-lg font-semibold text-foreground">{tasks.length}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Open</dt>
            <dd className="text-lg font-semibold text-foreground">{tasks.length - done}</dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Done</dt>
            <dd className="text-lg font-semibold text-foreground">{done}</dd>
          </div>
        </dl>
      </header>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Tabs only when tasks go both ways; otherwise "All" would be the same list. */}
        {fromPartner > 0 && toPartner > 0 ? (
        <div role="tablist" aria-label="Shared tasks" className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-all",
                tab === t.id ? "bg-background text-foreground shadow-sm ring-1 ring-border/60" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
              <span className="rounded-full bg-muted px-1.5 text-[10px] text-muted-foreground">{t.count}</span>
            </button>
          ))}
        </div>
        ) : <span />}
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks…" className="h-9 pl-8" aria-label="Search shared tasks" />
        </div>
      </div>

      {/* Task list */}
      <section className="overflow-hidden rounded-xl border border-border bg-card" data-testid="partner-tasks">
        {visible.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">No tasks match.</p>
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((task) => {
              const incoming = task.direction === "from_partner";
              return (
                <li key={task.id}>
                  <Link
                    href={task.openHref ?? collaborationTaskHref({ id: task.id, boardId: task.boardId, ownBoard: task.ownBoard })}
                    data-testid={incoming ? "partner-task-from" : "partner-task-to"}
                    className="group flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/50 focus:bg-muted/50 focus:outline-none"
                  >
                    <span
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
                        incoming ? "bg-blue-500/10 text-blue-600 dark:text-blue-400" : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                      )}
                      title={incoming ? `Shared with us by ${partner.name}` : `Shared by us with ${partner.name}`}
                    >
                      {incoming ? <ArrowDownLeft className="h-4 w-4" aria-hidden /> : <ArrowUpRight className="h-4 w-4" aria-hidden />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground group-hover:text-primary">{task.title}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {incoming ? "Shared with us" : "Shared by us"} · {task.boardLabel}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "hidden shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium sm:inline-flex",
                        task.completed
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                          : "border-border bg-muted/60 text-foreground/80"
                      )}
                    >
                      {task.ended ? "Stopped" : task.status ?? "—"}
                    </span>
                    <span className="hidden shrink-0 sm:inline-flex">
                      <PriorityChip priority={task.priority} />
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
