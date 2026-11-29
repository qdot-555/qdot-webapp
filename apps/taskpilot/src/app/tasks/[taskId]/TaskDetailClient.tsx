"use client";

import type { UpstreamCustomerCard } from "@/components/customers/TaskCustomersSection";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Building2, Clock, CheckCircle2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TaskFormSheet } from "@/components/board/TaskFormSheet";
import type { TaskDTO, ColumnDTO } from "@/components/board/board-types";
import type { OrgMembershipRole } from "@/lib/auth";
import { parseDurationInputToMinutes } from "@/lib/worklog/utils";
import type { CollaborationRecordNotice } from "@/components/board/TaskFormSheet";

export interface TaskDetailClientProps {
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
  /** A collaborator's immediate upstream organization, shown as its customer (display only). */
  upstreamCustomer?: UpstreamCustomerCard | null;
  /** A collaborator org's view of a delegated task (no time tracking: the server refuses it). */
  collaboratorView?: boolean;
  /** The board this task is shown over (the delegated board projection) instead of the summary card. */
  backdrop?: ReactNode;
  /** Where closing the panel goes (the board without a selected task). */
  closeHref?: string;
  /** Closing handled by the board that opened the panel (no navigation); renders the panel only. */
  onClose?: () => void;
  /** Fields the server allows this caller to change (S4); the form and the save follow it. */
  editableFields?: string[];
  /** "panel": render the task in place (a column of the collaboration split view). */
  presentation?: "sheet" | "panel";
  /** A collaboration task (migration 0077), shared by two organizations. */
  isCollaborationTask?: boolean;
  /** A stopped collaboration kept as the partner's read-only record. */
  collaborationRecord?: CollaborationRecordNotice | null;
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
  upstreamCustomer = null,
  collaboratorView = false,
  backdrop,
  closeHref,
  onClose,
  editableFields,
  presentation = "sheet",
  isCollaborationTask = false,
  collaborationRecord = null,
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
    // Send only what changed and what this caller may change. Resending unchanged
    // fields used to clear them (a status click sent an empty description and assignee
    // list), and a delegate's save carried the title the server refuses.
    const editable = editableFields ? new Set(editableFields) : null;
    const may = (field: string) => !editable || editable.has(field);
    const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
    const minutes = (input: unknown) => (typeof input === "string" && input.trim() ? parseDurationInputToMinutes(input) : null);

    const body: Record<string, unknown> = {};
    if (values.title !== undefined && values.title !== t.title && may("title")) body.title = values.title;
    if (values.description !== undefined && (values.description || null) !== (t.description || null) && may("description")) {
      body.description = values.description || null;
    }
    if (values.columnId !== undefined && values.columnId !== t.columnId && may("columnId")) body.columnId = values.columnId;
    if (values.priority !== undefined && values.priority !== t.priority && may("priority")) body.priority = values.priority;
    if (values.dueDate !== undefined && (values.dueDate || null) !== (t.dueDate ? t.dueDate.slice(0, 10) : null) && may("dueDate")) {
      body.dueDate = values.dueDate || null;
    }
    if (values.originalEstimate !== undefined && minutes(values.originalEstimate) !== (t.originalEstimateMinutes ?? null) && may("originalEstimateMinutes")) {
      body.originalEstimateMinutes = minutes(values.originalEstimate);
    }
    if (values.remainingEstimate !== undefined && minutes(values.remainingEstimate) !== (t.remainingEstimateMinutes ?? null) && may("remainingEstimateMinutes")) {
      body.remainingEstimateMinutes = minutes(values.remainingEstimate);
    }
    if (values.assigneeUserIds !== undefined && !sameIds(values.assigneeUserIds, (t.assignees ?? []).map((a) => a.userId)) && may("assigneeUserIds")) {
      body.assigneeUserIds = values.assigneeUserIds;
    }
    if (values.customerIds !== undefined && !sameIds(values.customerIds, (t.customers ?? []).map((c) => c.id)) && may("customerIds")) {
      body.customerIds = values.customerIds;
    }
    if (delegation && may("delegationReason")) {
      body.delegationReason = delegation.reason;
      body.delegationAttachments = delegation.attachments;
    }
    if (descriptionAttachments && descriptionAttachments.length > 0 && may("descriptionAttachments")) {
      body.descriptionAttachments = descriptionAttachments;
    }
    if (Object.keys(body).length === 0) return;

    const res = await fetch(`/api/tasks/${t.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update task");
  };

  const effectiveColumns = columns.length > 0 ? columns : [column];

  const formSheet = (
    <TaskFormSheet
      key={task.id}
      mode="edit"
      presentation={presentation}
      isCollaborationTask={isCollaborationTask}
      open={presentation === "panel" ? true : sheetOpen}
      onOpenChange={(open) => {
        setSheetOpen(open);
        if (!open && onClose) onClose();
        // Replaces this page, so Back afterwards does not reopen the task just closed.
        else if (!open && closeHref) router.replace(closeHref, { scroll: false });
      }}
      task={task}
      readOnly={Boolean(collaborationRecord)}
      collaborationRecord={collaborationRecord}
      editableFields={editableFields}
      upstreamCustomer={upstreamCustomer}
      collaboratorView={collaboratorView}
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
  );

  // A split-view column: just the task, in place. Closing it is the column's business.
  if (presentation === "panel") return formSheet;

  // Over the delegated board projection: the board stays in view behind the panel.
  if (backdrop || onClose) {
    return (
      <>
        {backdrop}
        {formSheet}
      </>
    );
  }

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

      {formSheet}
    </div>
  );
}
