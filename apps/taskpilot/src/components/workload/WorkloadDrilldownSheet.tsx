"use client";

import Link from "next/link";
import { CalendarClock, ExternalLink, FolderKanban, ListTodo } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { useWorkloadDrilldown } from "@/lib/hooks/useWorkload";
import { formatDueDate, getDrilldownHeadline } from "@/lib/workload/dashboard";
import type { WorkloadBucketKey, WorkloadPriorityKey } from "@/lib/workload/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";

type DrilldownState = {
  open: boolean;
  assigneeUserId: string | null;
  bucket: WorkloadBucketKey;
  title: string;
};

export function WorkloadDrilldownSheet({
  workspaceId,
  boardId,
  priority,
  includeCompleted,
  state,
  onOpenChange,
}: {
  workspaceId: string | undefined;
  boardId: string | null;
  priority: WorkloadPriorityKey | null;
  includeCompleted: boolean;
  state: DrilldownState;
  onOpenChange: (open: boolean) => void;
}) {
  const query = useWorkloadDrilldown(
    workspaceId,
    {
      boardId,
      assigneeUserId: state.assigneeUserId,
      bucket: state.bucket,
      includeCompleted,
      priority,
    },
    state.open
  );

  const errorMessage =
    query.error instanceof ApiError
      ? query.error.message
      : query.error instanceof Error
        ? query.error.message
        : "Could not load drilldown details.";

  return (
    <Sheet open={state.open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{state.title || getDrilldownHeadline(state.bucket)}</SheetTitle>
          <SheetDescription>
            {query.data?.assignee.displayName ?? (state.assigneeUserId ? "Selected assignee" : "Unassigned")} ·{" "}
            {getDrilldownHeadline(state.bucket)}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-hidden px-4 pb-4">
          {query.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-24 w-full" />
              ))}
            </div>
          ) : query.isError ? (
            <Alert variant="destructive">
              <AlertTitle>Could not load detail</AlertTitle>
              <AlertDescription className="space-y-3">
                <p>{errorMessage}</p>
                <Button variant="outline" size="sm" onClick={() => query.refetch()}>
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <ScrollArea className="h-[calc(100vh-10rem)] pr-4">
              <div className="space-y-3">
                {(query.data?.tasks ?? []).length === 0 ? (
                  <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
                    No tasks match this slice right now.
                  </div>
                ) : (
                  query.data?.tasks.map((task) => (
                    <div key={task.id} className="rounded-xl border p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="font-medium">{task.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {task.assigneeDisplayName ?? "Unassigned"} · {task.columnName}
                          </p>
                        </div>
                        <Badge variant="outline">{task.priority}</Badge>
                      </div>
                      <Separator className="my-3" />
                      <div className="grid gap-2 text-sm text-muted-foreground">
                        <div className="flex items-center gap-2">
                          <FolderKanban className="h-4 w-4" />
                          <span>{task.boardName}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <CalendarClock className="h-4 w-4" />
                          <span>{formatDueDate(task.dueDate)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <ListTodo className="h-4 w-4" />
                          <span>{task.completedAt ? "Completed" : "Open"}</span>
                        </div>
                      </div>
                      <Button asChild className="mt-4 w-full" variant="outline" size="sm">
                        <Link href={`/board/${task.boardId}`}>
                          Open board
                          <ExternalLink className="h-4 w-4" />
                        </Link>
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export type { DrilldownState };
