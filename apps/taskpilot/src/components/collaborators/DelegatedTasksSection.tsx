"use client";

import Link from "next/link";
import {
  Building2,
  ArrowRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { OrgMembershipRole } from "@/lib/auth";
import { delegatedBoardTaskHref } from "@/lib/tasks/collaboration-links";

export interface ActiveDelegatedTaskItem {
  id: string;
  title: string;
  priority: "low" | "medium" | "high" | "urgent";
  dueDate: string | null;
  updatedAt: string;
  boardId: string;
  boardName: string;
  columnId: string;
  columnName: string;
  delegatedByOrgId: string;
  delegatedByOrgName: string;
  workspaceId?: string;
}

interface DelegatedTasksSectionProps {
  tasks: ActiveDelegatedTaskItem[];
  currentUserId: string;
  currentUserRole?: OrgMembershipRole;
  activeOrgId?: string | null;
  activeWorkspaceName?: string;
  members?: Array<{ userId: string; displayName: string; avatarUrl: string | null; role?: string }>;
}

export function DelegatedTasksSection({
  tasks,
  activeWorkspaceName = "Workspace",
}: DelegatedTasksSectionProps) {
  if (tasks.length === 0) {
    return null;
  }

  return (
    <section className="mt-10 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2 text-foreground">
            <Building2 className="h-5 w-5 text-primary" />
            Shared with us ({tasks.length})
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Tasks other organizations are working on with {activeWorkspaceName}.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
        {tasks.map((task) => (
          <Link
            key={task.id}
            href={delegatedBoardTaskHref(task.boardId, task.id)}
            className="group flex flex-col justify-between rounded-xl border border-border bg-card p-4 transition-all hover:border-primary/50 hover:shadow-md cursor-pointer min-h-[120px]"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Badge
                  variant="outline"
                  className="text-[10px] font-medium border-primary/30 bg-primary/10 text-primary truncate max-w-[180px]"
                >
                  <Building2 className="h-3.5 w-3.5 mr-1 shrink-0" />
                  From: {task.delegatedByOrgName}
                </Badge>
                <Badge variant="secondary" className="capitalize text-[10px] shrink-0">
                  {task.priority}
                </Badge>
              </div>

              <h3 className="font-semibold text-foreground group-hover:text-primary transition-colors line-clamp-2 text-sm leading-snug">
                {task.title}
              </h3>
            </div>

            <div className="mt-3 pt-2 border-t border-border/50 flex items-center justify-between text-[11px] text-muted-foreground">
              <span className="truncate">Status: {task.columnName}</span>
              <span className="flex items-center gap-1 text-primary group-hover:underline shrink-0 font-medium">
                Open task <ArrowRight className="h-3 w-3" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
