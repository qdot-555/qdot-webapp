"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Building2, Clock, CheckCircle2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TaskFormSheet } from "@/components/board/TaskFormSheet";
import type { TaskDTO, ColumnDTO } from "@/components/board/board-types";
import type { OrgMembershipRole } from "@/lib/auth";

interface TaskDetailClientProps {
  task: TaskDTO;
  column: ColumnDTO;
  columns?: ColumnDTO[];
  members?: Array<{ userId: string; displayName: string; avatarUrl: string | null; role?: string }>;
  boardId: string;
  boardOrgId?: string | null;
  boardWorkspaceId?: string | null;
  boardName: string;
  currentUserId: string;
  currentUserRole?: OrgMembershipRole;
  workspaceName?: string;
  delegatingOrgName?: string | null;
}

export function TaskDetailClient({
  task,
  column,
  columns = [],
  members = [],
  boardId,
  boardOrgId,
  boardWorkspaceId,
  boardName,
  currentUserId,
  currentUserRole,
  workspaceName = "Workspace",
  delegatingOrgName,
}: TaskDetailClientProps) {
  const router = useRouter();
  const [sheetOpen, setSheetOpen] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const executeEditTaskPatch = async (
    t: TaskDTO,
    values: any,
    delegation?: any,
    descriptionAttachments?: any
  ) => {
    const body: Record<string, unknown> = {
      title: values.title,
      description: values.description || null,
      columnId: values.columnId,
      priority: values.priority ?? "medium",
      assigneeUserIds: values.assigneeUserIds ?? [],
      dueDate: values.dueDate || null,
    };
    if (delegation) {
      body.delegationReason = delegation.reason;
      body.delegationAttachments = delegation.attachments;
    }
    if (descriptionAttachments && descriptionAttachments.length > 0) {
      body.descriptionAttachments = descriptionAttachments;
    }
    const res = await fetch(`/api/tasks/${t.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update task");
  };

  const effectiveColumns = columns.length > 0 ? columns : [column];

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <Button asChild variant="ghost" size="sm" className="gap-1.5 text-xs text-muted-foreground">
          <Link href="/dashboard">
            <ArrowLeft className="h-4 w-4" /> Back to Dashboard
          </Link>
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => setSheetOpen(true)}
          className="text-xs gap-1.5"
        >
          Open Task Panel
        </Button>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 space-y-4 shadow-sm">
        <div className="flex items-center gap-2 flex-wrap">
          {delegatingOrgName && (
            <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary text-xs">
              <Building2 className="h-3.5 w-3.5 mr-1" />
              Delegated by {delegatingOrgName}
            </Badge>
          )}
          <Badge variant="secondary" className="capitalize text-xs">
            Priority: {task.priority}
          </Badge>
          <Badge variant="outline" className="text-xs">
            Status: {column.name}
          </Badge>
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {task.title}
        </h1>

        {task.description && (
          <div className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap pt-2">
            {task.description}
          </div>
        )}

        <div className="pt-4 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
          {delegatingOrgName ? (
            <span>Viewing from {workspaceName} · Owned by {delegatingOrgName}</span>
          ) : (
            <span>Active in {workspaceName}</span>
          )}
          <Button size="sm" onClick={() => setSheetOpen(true)}>
            View / Edit Task Details
          </Button>
        </div>
      </div>

      <TaskFormSheet
        key={task.id}
        mode="edit"
        open={sheetOpen}
        onOpenChange={(open) => {
          setSheetOpen(open);
        }}
        task={task}
        readOnly={false}
        boardId={boardId}
        boardOrgId={boardOrgId || ""}
        boardWorkspaceId={boardWorkspaceId || ""}
        workspaceName={workspaceName}
        boardOrgName={delegatingOrgName || "Partner"}
        boardName={boardName || "Board"}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        columns={effectiveColumns}
        members={members as any}
        customerList={[]}
        collaboratorList={[]}
        canCreateCustomer={false}
        submitting={submitting}
        setSubmitting={setSubmitting}
        executeEditTaskPatch={executeEditTaskPatch}
        onStatusChange={async (tId, newColId) => {
          await executeEditTaskPatch(task, { columnId: newColId });
          router.refresh();
        }}
        onTaskDeleted={() => {
          router.push("/dashboard");
        }}
        onAfterMutate={() => router.refresh()}
      />
    </div>
  );
}
