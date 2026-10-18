"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowDownLeft, ArrowUpRight, Building2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PartnerTask } from "@/lib/tasks/collaboration-partners";
import { collaborationTaskHref } from "@/lib/tasks/collaboration-links";

interface PartnerCollaborationViewProps {
  partner: { id: string; name: string };
  tasks: PartnerTask[];
  workspaceName?: string;
}

/** Tasks shared between the viewer's organization and one immediate collaboration neighbour. */
export function PartnerCollaborationView({ partner, tasks, workspaceName = "Workspace" }: PartnerCollaborationViewProps) {
  const fromPartner = tasks.filter((t) => t.direction === "from_partner");
  const toPartner = tasks.filter((t) => t.direction === "to_partner");

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8">
      <Button asChild variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
        <Link href="/dashboard">
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>
      </Button>

      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Collaboration</p>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <Building2 className="h-6 w-6 text-primary" />
          {partner.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          Tasks shared between {workspaceName} and {partner.name}. Only tasks delegated directly between the two
          organizations are listed.
        </p>
      </header>

      <TaskGroup
        title={`Delegated to us by ${partner.name}`}
        icon={<ArrowDownLeft className="h-4 w-4" />}
        tasks={fromPartner}
        testId="partner-tasks-from"
      />
      <TaskGroup
        title={`Delegated by us to ${partner.name}`}
        icon={<ArrowUpRight className="h-4 w-4" />}
        tasks={toPartner}
        testId="partner-tasks-to"
      />
    </div>
  );
}

function TaskGroup({ title, icon, tasks, testId }: { title: string; icon: React.ReactNode; tasks: PartnerTask[]; testId: string }) {
  if (tasks.length === 0) return null;
  return (
    <section className="space-y-3" data-testid={testId}>
      <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        {icon}
        {title} ({tasks.length})
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
        {tasks.map((task) => (
          <Link
            key={task.id}
            href={collaborationTaskHref({ id: task.id, boardId: task.boardId, ownBoard: task.ownBoard })}
            className="group flex min-h-[110px] flex-col justify-between rounded-xl border border-border bg-card p-4 transition-all hover:border-primary/50 hover:shadow-md"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] text-muted-foreground">{task.boardLabel}</span>
                <Badge variant="secondary" className="shrink-0 text-[10px] capitalize">
                  {task.priority}
                </Badge>
              </div>
              <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground group-hover:text-primary">
                {task.title}
              </h3>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-2 text-[11px] text-muted-foreground">
              <span className="truncate">Status: {task.status ?? "—"}</span>
              <span className="flex shrink-0 items-center gap-1 font-medium text-primary group-hover:underline">
                Open task <ArrowRight className="h-3 w-3" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
