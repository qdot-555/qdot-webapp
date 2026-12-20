"use client";

import type { UpstreamCustomerCard } from "@/components/customers/TaskCustomersSection";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  Check,
  ChevronDown,
  Copy,
  FolderInput,
  FolderOpen,
  Handshake,
  Info,
  Link2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Repeat,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

import {
  EditableTaskTitle,
  PriorityChip,
  PropertyRow,
  RailSectionHeading,
  StatusChip,
  TaskSheetSectionLabel,
  propertyFieldClass,
  taskSheetTabTriggerClass,
  taskSheetTabsListClass,
} from "@/components/board/task-sheet-ui";
import { TaskStatusPicker, type StatusOption } from "@/components/board/TaskStatusPicker";
import {
  evaluateColumnTransition,
  formatTransitionDenial,
  type TransitionEdge,
} from "@/lib/workflow-rules";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { API } from "@/lib/api-paths";
import { DelegateTaskConfirmDialog } from "@/components/board/DelegateTaskConfirmDialog";
import type { DelegationUploadedFile } from "@/components/board/DelegateTaskConfirmDialog";
import { DescriptionAttachmentsCumulative } from "@/components/board/DescriptionAttachmentsCumulative";
import { StorageUploadHint } from "@/components/board/StorageUploadHint";
import { TaskActivityTimeline } from "@/components/board/TaskActivityTimeline";
import { TaskWorklogPanel } from "@/components/board/TaskWorklogPanel";
import { TaskConversationPanel } from "@/components/board/TaskConversationPanel";
import { TaskEscalatePanel } from "@/components/board/TaskEscalatePanel";
import { MentionTextarea } from "@/components/mentions/MentionTextarea";
import { RichTextEditor } from "@/components/richtext/RichTextEditor";
import { RichTextContent } from "@/components/richtext/RichTextContent";
import {
  createLocalMentionSearch,
  createTaskMentionSearch,
  type MentionSearchFn,
} from "@/components/mentions/search";
import { MENTIONS_ENABLED } from "@/lib/mentions/feature";
import { RICHTEXT_ENABLED } from "@/lib/richtext/feature";
import type { Member, TaskDTO, TaskCollaboratorDTO, CollaboratorOption, TaskSheetTab, TaskTimeSummary } from "@/components/board/board-types";
import { TaskFormSchema, type TaskFormValues } from "@/lib/task-form-schema";
import type { CustomerLite } from "@/lib/customer-lite";
import type { CustomerData } from "@/lib/validations";
import { cn } from "@/lib/utils";
import { MultiCustomerPicker } from "@/components/customers/MultiCustomerPicker";
import { MultiAssigneePicker } from "@/components/board/MultiAssigneePicker";
import { TaskCustomersSection } from "@/components/customers/TaskCustomersSection";
import { TaskCollaboratorsSection } from "@/components/collaborators/TaskCollaboratorsSection";
import { TaskDelegationManager } from "@/components/collaborators/TaskDelegationManager";
import { useUpdateUserPreferences, useUserPreferences } from "@/lib/hooks/useUserPreferences";
import { CollaborationUpdateNotice } from "@/components/collaborators/CollaborationUpdateNotice";
import { InviteCollaboratorDialog } from "@/components/collaborators/InviteCollaboratorDialog";
import {
  canManageCollaborators,
  canManageCredentials,
  canViewCredentials,
  isCollaboratorRole,
  type OrgMembershipRole,
} from "@/lib/auth/roles";
import { CustomerDetailDialog } from "@/components/customers/CustomerDetailDialog";
import { CustomerCredentialsDialog } from "@/components/credentials";
import CustomerFormDialog from "@/app/settings/(organization)/customers/CustomerFormDialog";
import {
  formatDurationShort,
  minutesToDurationInput,
  parseDurationInputToMinutes,
} from "@/lib/worklog/utils";
import { assigneeSetsEqual, diffAssignees } from "@/lib/tasks/assignees";
import { isDoneColumnKind } from "@/lib/tasks/completion";

type ColumnLite = { id: string; name: string; columnKind?: string };

const EMPTY_WORKFLOW_TRANSITIONS: TransitionEdge[] = [];

/**
 * The edit form's values for a task. `excludeCollaboratorIds`: for a collaborator, its own and
 * the delegator's ids are not listed as collaborators (null: list everyone).
 */
function editFormValues(
  task: TaskDTO,
  excludeCollaboratorIds: Array<string | undefined> | null
): { values: TaskFormValues; regularAssigneeIds: string[] } {
  const rawCollaboratorIds = (task.collaborators ?? []).map((c) => c.userId);
  const collaboratorIds = excludeCollaboratorIds
    ? rawCollaboratorIds.filter((id) => !excludeCollaboratorIds.includes(id))
    : rawCollaboratorIds;
  const collaboratorIdSet = new Set(collaboratorIds);

  // assigneeUserIds = only regular (non-collaborator) member and upstream assignee IDs
  const regularAssigneeIds = (task.assignees ?? [])
    .map((a) => a.userId)
    .filter((id) => !collaboratorIdSet.has(id));

  return {
    regularAssigneeIds,
    values: {
      title: task.title,
      description: task.description ?? "",
      columnId: task.columnId,
      priority: task.priority ?? "medium",
      assigneeUserIds: regularAssigneeIds,
      customerIds: (task.customers ?? [])
        .map((c) => c.id)
        .filter((id) =>
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
        ),
      collaboratorUserIds: collaboratorIds,
      dueDate: task.dueDate ? task.dueDate.slice(0, 10) : "",
      originalEstimate: minutesToDurationInput(task.originalEstimateMinutes),
      remainingEstimate: minutesToDurationInput(task.remainingEstimateMinutes),
      repeatEnabled: false,
      recurrenceType: "daily",
      recurrenceConfig: { interval: 1 },
    },
  };
}

/** Title and description outside a Sheet (presentation "panel"): plain elements, no dialog context. */
function PanelTitle({ className, ...rest }: React.ComponentProps<"h2">) {
  return <h2 className={cn("text-foreground font-semibold", className)} {...rest} />;
}

function PanelDescription({ className, ...rest }: React.ComponentProps<"p">) {
  return <p className={cn("text-muted-foreground text-sm", className)} {...rest} />;
}

function emptyCreateValues(
  columnId: string,
  options?: { defaultAssigneeUserId?: string | null }
): TaskFormValues {
  const selfId = options?.defaultAssigneeUserId;
  return {
    title: "",
    description: "",
    columnId,
    priority: "medium",
    assigneeUserIds: selfId ? [selfId] : [],
    collaboratorUserIds: [],
    customerIds: [],
    dueDate: "",
    originalEstimate: "",
    remainingEstimate: "",
    repeatEnabled: false,
    recurrenceType: "daily",
    recurrenceConfig: { interval: 1 },
  };
}

function AutoDescriptionField({
  form,
  id,
  readOnly,
  className,
  search,
}: {
  form: UseFormReturn<TaskFormValues>;
  id: string;
  readOnly?: boolean;
  className?: string;
  search: MentionSearchFn;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const value = form.watch("description") ?? "";

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(el.scrollHeight, 48)}px`;
  }, []);

  useEffect(() => {
    resize();
  }, [value, resize]);

  const handleChange = (v: string) =>
    form.setValue("description", v, { shouldDirty: true, shouldValidate: true });

  if (RICHTEXT_ENABLED) {
    return (
      <RichTextEditor
        value={value}
        onChange={handleChange}
        search={search}
        mentionsEnabled={MENTIONS_ENABLED}
        readOnly={readOnly}
        placeholder="Optional details — use @ to mention a member or customer"
        className={className}
        ariaLabel="Task description"
      />
    );
  }

  return (
    <MentionTextarea
      id={id}
      ref={ref}
      value={value}
      onChange={handleChange}
      search={search}
      mentionsEnabled={MENTIONS_ENABLED}
      placeholder="Optional details — use @ to mention a member or customer"
      rows={2}
      readOnly={readOnly}
      className={cn("min-h-[3rem] resize-none overflow-hidden", className)}
    />
  );
}

function RecurrenceFields({
  form,
  showMinuteRecurrence = false,
}: {
  form: UseFormReturn<TaskFormValues>;
  showMinuteRecurrence?: boolean;
}) {
  const recurrenceType = form.watch("recurrenceType") ?? "daily";
  const cfg = form.watch("recurrenceConfig");

  return (
    <div className="space-y-3 border-l-2 border-muted pl-3">
      <div className="space-y-1.5">
        <Label htmlFor="task-recurrence-type">Frequency</Label>
        <Select
          value={recurrenceType}
          onValueChange={(v) => {
            form.setValue("recurrenceType", v as TaskFormValues["recurrenceType"]);
            const prev = form.getValues("recurrenceConfig") ?? {};
            if (v === "weekly") {
              form.setValue("recurrenceConfig", { ...prev, interval: prev.interval ?? 1 });
            } else if (v === "monthly") {
              form.setValue("recurrenceConfig", { ...prev, dayOfMonth: prev.dayOfMonth ?? 1 });
            } else {
              form.setValue("recurrenceConfig", { ...prev, interval: prev.interval ?? 1 });
            }
          }}
        >
          <SelectTrigger id="task-recurrence-type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="daily">Daily</SelectItem>
            <SelectItem value="weekly">Weekly</SelectItem>
            <SelectItem value="monthly">Monthly</SelectItem>
            <SelectItem value="custom">Custom</SelectItem>
            {showMinuteRecurrence ? (
              <SelectItem value="minute">Every minute (testing, max 5)</SelectItem>
            ) : null}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="task-recurrence-interval">Every</Label>
          <Input
            id="task-recurrence-interval"
            type="number"
            min={1}
            className="w-16"
            value={cfg?.interval ?? 1}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              if (!isNaN(n) && n >= 1) {
                form.setValue("recurrenceConfig", {
                  ...(form.getValues("recurrenceConfig") ?? {}),
                  interval: n,
                });
              }
            }}
          />
        </div>
        <p className="pb-2 text-sm text-muted-foreground">
          {recurrenceType === "daily" && "day(s)"}
          {recurrenceType === "weekly" && "week(s)"}
          {recurrenceType === "monthly" && "month(s)"}
          {recurrenceType === "custom" && "day(s)"}
          {recurrenceType === "minute" && "min(s)"}
        </p>
        {recurrenceType === "weekly" && (
          <div className="min-w-full space-y-1.5 sm:min-w-0">
            <span className="text-sm font-medium">On</span>
            <div className="flex flex-wrap gap-1">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => {
                const days = form.watch("recurrenceConfig")?.daysOfWeek ?? [];
                const checked = days.includes(i);
                return (
                  <Button
                    key={day}
                    type="button"
                    variant={checked ? "default" : "outline"}
                    size="sm"
                    className="h-8 px-2 text-xs"
                    onClick={() => {
                      const next = checked
                        ? days.filter((d) => d !== i)
                        : [...days, i].sort((a, b) => a - b);
                      form.setValue("recurrenceConfig", {
                        ...(form.getValues("recurrenceConfig") ?? {}),
                        daysOfWeek: next.length ? next : undefined,
                      });
                    }}
                  >
                    {day}
                  </Button>
                );
              })}
            </div>
          </div>
        )}
        {recurrenceType === "monthly" && (
          <div className="space-y-1.5">
            <Label htmlFor="task-day-of-month">Day of month</Label>
            <Select
              value={String(form.watch("recurrenceConfig")?.dayOfMonth ?? 1)}
              onValueChange={(v) => {
                const val = v === "last" ? "last" : parseInt(v, 10);
                form.setValue("recurrenceConfig", {
                  ...(form.getValues("recurrenceConfig") ?? {}),
                  dayOfMonth: val,
                });
              }}
            >
              <SelectTrigger id="task-day-of-month" className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {d}
                  </SelectItem>
                ))}
                <SelectItem value="last">Last day</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="task-recurrence-end">End date (optional)</Label>
        <Input
          id="task-recurrence-end"
          type="date"
          className="w-full max-w-[12rem]"
          value={form.watch("recurrenceConfig")?.endDate ?? ""}
          onChange={(e) => {
            form.setValue("recurrenceConfig", {
              ...(form.getValues("recurrenceConfig") ?? {}),
              endDate: e.target.value || undefined,
            });
          }}
        />
      </div>
    </div>
  );
}

type DescriptionDraftFile = {
  id: string;
  file: File;
  /** Editable stem (extension is locked separately). */
  displayName: string;
  /** Original extension including leading dot, e.g. ".pdf", or "". */
  extension: string;
};

const MAX_ATTACHMENT_NAME_LEN = 200;

function splitFileName(name: string): { stem: string; extension: string } {
  const base = name.replace(/^.*[/\\]/, "").replace(/\0/g, "") || "file";
  const lastDot = base.lastIndexOf(".");
  if (lastDot <= 0) return { stem: base, extension: "" };
  return { stem: base.slice(0, lastDot), extension: base.slice(lastDot) };
}

function sanitizeStem(raw: string, extension: string): string {
  let stem = raw.replace(/[/\\]/g, "").replace(/\0/g, "").replace(/[\u0000-\u001f\u007f]/g, "");
  const maxStem = Math.max(1, MAX_ATTACHMENT_NAME_LEN - extension.length);
  return stem.slice(0, maxStem);
}

function finalDraftFileName(draft: DescriptionDraftFile): string {
  const stem = draft.displayName.trim() || "file";
  return `${sanitizeStem(stem, draft.extension)}${draft.extension}`.slice(
    0,
    MAX_ATTACHMENT_NAME_LEN
  );
}

function isDraftNameValid(draft: DescriptionDraftFile): boolean {
  return draft.displayName.trim().length > 0;
}

function draftsHaveInvalidNames(drafts: DescriptionDraftFile[]): boolean {
  return drafts.some((d) => !isDraftNameValid(d));
}

function createDescriptionDraft(file: File): DescriptionDraftFile {
  const { stem, extension } = splitFileName(file.name);
  return {
    id: crypto.randomUUID(),
    file,
    displayName: sanitizeStem(stem, extension) || "file",
    extension,
  };
}

function formatDraftFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function draftFileTypeLabel(draft: DescriptionDraftFile): string {
  const ext = draft.extension.replace(/^\./, "").toUpperCase();
  if (ext) return ext;
  const subtype = draft.file.type.split("/")[1];
  return subtype ? subtype.toUpperCase() : "FILE";
}

async function uploadDescriptionFiles(
  taskId: string,
  drafts: DescriptionDraftFile[]
): Promise<DelegationUploadedFile[]> {
  const out: DelegationUploadedFile[] = [];
  for (const draft of drafts) {
    const fileName = finalDraftFileName(draft);
    const named = new File([draft.file], fileName, {
      type: draft.file.type,
      lastModified: draft.file.lastModified,
    });
    const fd = new FormData();
    fd.append("file", named);
    const res = await fetch(API.TASK_DESCRIPTION_UPLOAD(taskId), {
      method: "POST",
      body: fd,
      credentials: "include",
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      file?: {
        stagingToken?: string;
        storagePath?: string | null;
        fileName: string;
        sizeBytes: number;
        contentType?: string | null;
        provider?: string;
        fellBackToPlatform?: boolean;
      };
    };
    if (!res.ok || !data.ok || !data.file) {
      throw new Error(data.error || "Upload failed");
    }
    if (data.file.fellBackToPlatform) {
      toast.message("Couldn't save to Google Drive — saved to TaskPilot Storage instead");
    }
    out.push({
      stagingToken: data.file.stagingToken,
      storagePath: data.file.storagePath,
      fileName: data.file.fileName,
      sizeBytes: data.file.sizeBytes,
      contentType: data.file.contentType ?? null,
      provider: data.file.provider,
      fellBackToPlatform: data.file.fellBackToPlatform,
    });
  }
  return out;
}

/** Why a collaboration ended, shown on the partner's read-only record. */
export type CollaborationRecordNotice = { endedByOrgName: string | null; endedAt: string | null; reason: string | null };

export type TaskFormSheetProps =
  | {
      mode: "create";
      open: boolean;
      onOpenChange: (open: boolean) => void;
      boardId: string;
      boardOrgId: string;
      boardWorkspaceId: string;
      workspaceName?: string;
      boardOrgName?: string;
      columns: ColumnLite[];
      members: Member[];
      customerList: CustomerLite[];
      collaboratorList?: CollaboratorOption[];
      currentUserRole?: OrgMembershipRole;
      canCreateCustomer?: boolean;
      onCustomerCreated?: (customer: CustomerData) => void;
      submitting: boolean;
      setSubmitting: (v: boolean) => void;
      initialColumnId?: string | null;
      onTaskCreated: (task: TaskDTO) => void;
      onAfterMutate?: () => void;
      currentUserId?: string;
      delegatorInfo?: {
        userId: string;
        displayName: string;
        orgName?: string;
        email?: string;
        phoneNumber?: string;
      } | null;
      /** When true, default-assign the creator and warn if they remove themselves. */
      restrictedToAssigned?: boolean;
    }
  | {
      mode: "edit";
      open: boolean;
      onOpenChange: (open: boolean) => void;
      task: TaskDTO;
      readOnly: boolean;
      /** Fields the server allows this caller to change (S4). When set, it decides each field. */
      editableFields?: string[];
      /** A collaborator's immediate upstream organization, shown as its customer (display only). */
      upstreamCustomer?: UpstreamCustomerCard | null;
      /** A collaborator org's view of a delegated task: no Time tab (the server refuses its time data). */
      collaboratorView?: boolean;
      boardId: string;
      boardName: string;
      currentUserId?: string;
      currentUserRole?: OrgMembershipRole;
      delegatorInfo?: {
        userId: string;
        displayName: string;
        orgName?: string;
        email?: string;
        phoneNumber?: string;
      } | null;
      /** When true, warn if the user removes themselves (task will disappear for them). */
      restrictedToAssigned?: boolean;
      columns: ColumnLite[];
      members: Member[];
      customerList: CustomerLite[];
      collaboratorList?: CollaboratorOption[];
      canCreateCustomer?: boolean;
      onCustomerCreated?: (customer: CustomerData) => void;
      submitting: boolean;
      setSubmitting: (v: boolean) => void;
      executeEditTaskPatch: (
        task: TaskDTO,
        values: TaskFormValues,
        delegation?: { reason: string; attachments: DelegationUploadedFile[] },
        descriptionAttachments?: DelegationUploadedFile[]
      ) => Promise<boolean | void>;
      /** Applies status (column) change immediately — not part of form Save. */
      onStatusChange: (task: TaskDTO, columnId: string) => Promise<void>;
      onTaskDeleted?: (taskId: string) => void;
      /** Called after a successful duplicate so the board can open the new task. */
      onTaskCloned?: (newTaskId: string) => void;
      onAfterMutate?: () => void;
      onTaskTimeSummaryChange?: (taskId: string, summary: TaskTimeSummary) => void;
      initialTab?: TaskSheetTab;
      onTaskTabChange?: (tab: TaskSheetTab) => void;
      /** When true, the edit sheet fills the viewport. */
      fullWindow?: boolean;
      /**
       * "sheet" (default): the slide-over panel. "panel": the same task rendered in place, e.g. a
       * column of the collaboration split view, with no overlay, focus trap or full-window toggle.
       */
      presentation?: "sheet" | "panel";
      /** A collaboration task (migration 0077): its delegating side has no customers to show. */
      isCollaborationTask?: boolean;
      /** A stopped collaboration, kept read-only as the partner's record: why and by whom. */
      collaborationRecord?: CollaborationRecordNotice | null;
      onFullWindowChange?: (full: boolean) => void;
      /** When true (e.g. deep link from conversation notification), scroll/focus conversation in Overview. */
      focusCommentsOnOpen?: boolean;
      onFocusCommentsConsumed?: () => void;
      canManageWorkspace?: boolean;
      onCommentCountChange?: (taskId: string, count: number) => void;
      focusMessageId?: string | null;
      /** Board workflow edges; empty means unrestricted. */
      workflowTransitions?: TransitionEdge[];
      boardOrgId?: string;
      boardWorkspaceId?: string;
      workspaceName?: string;
      boardOrgName?: string;
      /** Owner/admin + feature flag; shows Browse files when customers linked. */
      canAccessFileExplorer?: boolean;
      onMoveToBoard?: () => void;
    };

export function TaskFormSheet(props: TaskFormSheetProps) {
  const router = useRouter();
  const form = useForm<TaskFormValues>({
    resolver: zodResolver(TaskFormSchema),
    // A panel's fields are on screen from the first render (a sheet's mount when it opens), so a
    // panel starts from the task itself instead of waiting for the reset below.
    defaultValues:
      props.mode === "edit" && props.presentation === "panel"
        ? editFormValues(
            props.task,
            (props.currentUserRole && isCollaboratorRole(props.currentUserRole)) || props.delegatorInfo
              ? [props.currentUserId, props.delegatorInfo?.userId]
              : null
          ).values
        : emptyCreateValues(""),
  });
  const [browseCustomerPickerOpen, setBrowseCustomerPickerOpen] = useState(false);
  const [browseFilesBusy, setBrowseFilesBusy] = useState(false);
  const [credentialsCustomerId, setCredentialsCustomerId] = useState<string | null>(null);

  const titleId = useId();
  const descId = useId();
  const columnFieldId = useId();
  const priorityId = useId();
  const dueId = useId();
  const customerFieldId = useId();
  const collaboratorFieldId = useId();
  const assigneeId = useId();
  const originalEstimateId = useId();
  const remainingEstimateId = useId();
  const repeatCheckboxId = useId();

  const titleInputRef = useRef<HTMLInputElement>(null);
  const initialEditAssigneeRef = useRef<string[]>([]);
  const pendingAssigneeIdsRef = useRef<string[]>([]);
  const [delegateConfirmOpen, setDelegateConfirmOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [statusChanging, setStatusChanging] = useState(false);
  const statusChangingRef = useRef(false);
  const [dupTitle, setDupTitle] = useState("");
  const [dupSubmitting, setDupSubmitting] = useState(false);
  const [delegationAddedNames, setDelegationAddedNames] = useState<string[]>([]);
  const [descriptionDraftFiles, setDescriptionDraftFiles] = useState<DescriptionDraftFile[]>([]);
  const [descriptionAttachmentsRefreshKey, setDescriptionAttachmentsRefreshKey] = useState(0);
  const [descriptionUploading, setDescriptionUploading] = useState(false);
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [inviteCollaboratorOpen, setInviteCollaboratorOpen] = useState(false);
  const [invitedCollaborators, setInvitedCollaborators] = useState<CollaboratorOption[]>([]);
  const [viewCustomerId, setViewCustomerId] = useState<string | null>(null);
  const descriptionFileInputRef = useRef<HTMLInputElement>(null);
  const isCreate = props.mode === "create";
  const isEdit = props.mode === "edit";
  const editTask = isEdit ? props.task : null;
  const readOnly = isEdit && props.readOnly;
  const fullWindow = isEdit && Boolean(props.fullWindow);
  const panel = isEdit && props.presentation === "panel";
  const Title = panel ? PanelTitle : SheetTitle;
  const Description = panel ? PanelDescription : SheetDescription;
  // Legacy collaborator projection only. `editTask.isDelegated` is the board's "has delegations"
  // label and says nothing about the caller, so it must not make the owner's form read-only.
  const isDelegatedTask = Boolean(props.delegatorInfo);

  // Collaborators and delegated task recipients have no write access to task metadata (Due date, Estimates, Priority, Title, Description, etc.)
  // Only the creator who created the task has access.
  const isCollaborator = Boolean(
    (props.currentUserRole && isCollaboratorRole(props.currentUserRole)) ||
    isDelegatedTask
  );
  // Per-field permissions. On the task page the server sends the fields this caller may change
  // (S4); elsewhere the existing role rules apply. Only callers who may retitle a task
  // (owner-org writers) may also log time, duplicate, move or delete it. The server enforces all
  // of this; the form only mirrors it.
  const editableSet = props.mode === "edit" && props.editableFields ? new Set(props.editableFields) : null;
  const fieldReadOnly = (field: string) => {
    if (readOnly) return true;
    if (editableSet) return !editableSet.has(field);
    return field === "columnId" ? false : isCollaborator;
  };
  const canManageTask = !readOnly && (editableSet ? editableSet.has("title") : !isCollaborator);
  const collaboratorView = props.mode === "edit" && Boolean(props.collaboratorView);
  // A collaborator does not see the owner's time; on a collaboration task each side logs (and
  // sees) its own hours, so the partner has Time there.
  const isCollaborationTaskEdit = props.mode === "edit" && Boolean(props.isCollaborationTask);
  // Shared fields changed and not yet passed on (or just received): highlighted on the task.
  const [updatedFields, setUpdatedFields] = useState<string[]>([]);
  const highlight = (...fields: string[]) =>
    fields.some((f) => updatedFields.includes(f))
      ? "rounded-md bg-amber-500/[0.06] ring-2 ring-amber-400/70 ring-offset-2 ring-offset-background"
      : undefined;
  const showTime = !collaboratorView || isCollaborationTaskEdit;
  const canLogTime = isCollaborationTaskEdit ? !readOnly : canManageTask;
  const canSaveFields =
    !readOnly &&
    (editableSet
      ? ["title", "description", "priority", "dueDate", "originalEstimateMinutes", "remainingEstimateMinutes", "assigneeUserIds", "customerIds"].some((f) => editableSet.has(f))
      : !isCollaborator);
  const canCreateCustomer =
    !fieldReadOnly("customerIds") &&
    (props.canCreateCustomer ??
      (isCreate ? Boolean(props.boardOrgId) : false));
  const [activeTab, setActiveTab] = useState<TaskSheetTab>("overview");
  const [pendingCommentFocus, setPendingCommentFocus] = useState(false);

  // Mention suggestions: server-backed once a task exists, otherwise filter the
  // member/customer lists already loaded for the sheet (create mode).
  const descriptionMentionSearch = useMemo<MentionSearchFn>(
    () =>
      editTask
        ? createTaskMentionSearch(editTask.id)
        : createLocalMentionSearch(props.members, props.customerList),
    [editTask, props.members, props.customerList]
  );

  const editOpenKey = isEdit ? editTask?.id ?? "edit" : "create";
  const initialTabProp = isEdit ? props.initialTab : undefined;
  const focusCommentsOnOpenProp = isEdit ? props.focusCommentsOnOpen : undefined;

  useEffect(() => {
    if (!props.open) {
      setViewCustomerId(null);
      setPendingCommentFocus(false);
      return;
    }
    if (isEdit && initialTabProp) {
      setActiveTab(initialTabProp);
    } else {
      setActiveTab("overview");
    }
    if (isEdit && focusCommentsOnOpenProp) {
      setPendingCommentFocus(true);
    }
  }, [props.open, editOpenKey, initialTabProp, focusCommentsOnOpenProp, isEdit]);

  const handleTabChange = (tab: TaskSheetTab) => {
    setActiveTab(tab);
    if (isEdit) props.onTaskTabChange?.(tab);
  };

  const restrictedToAssigned =
    "restrictedToAssigned" in props ? Boolean(props.restrictedToAssigned) : false;
  const selfDefaultAssigneeId =
    restrictedToAssigned && props.currentUserId ? props.currentUserId : null;

  useEffect(() => {
    if (!props.open) return;
    if (isCreate) {
      const col = props.initialColumnId ?? props.columns[0]?.id ?? "";
      form.reset(
        emptyCreateValues(col, { defaultAssigneeUserId: selfDefaultAssigneeId })
      );
      setDescriptionDraftFiles([]);
    }
  }, [
    props.open,
    isCreate,
    isCreate ? props.initialColumnId : undefined,
    props.columns,
    form,
    selfDefaultAssigneeId,
  ]);

  useEffect(() => {
    if (!props.open || !isEdit || !editTask) return;
    const { values, regularAssigneeIds } = editFormValues(
      editTask,
      isCollaborator ? [props.currentUserId, props.delegatorInfo?.userId] : null
    );
    form.reset(values);
    initialEditAssigneeRef.current = regularAssigneeIds;
    setDelegateConfirmOpen(false);
    setDelegationAddedNames([]);
    pendingAssigneeIdsRef.current = [];
    setDescriptionDraftFiles([]);
    setDescriptionAttachmentsRefreshKey(0);
  }, [props.open, isEdit, editTask?.id, form]);

  useEffect(() => {
    if (!duplicateDialogOpen || !editTask) return;
    setDupTitle(`${editTask.title} (Copy)`);
  }, [duplicateDialogOpen, editTask?.id, editTask?.title]);

  // Autofocus title only when creating — edit mode keeps the idle pencil affordance visible.
  useEffect(() => {
    if (!props.open || readOnly || !isCreate) return;
    const t = requestAnimationFrame(() => titleInputRef.current?.focus());
    return () => cancelAnimationFrame(t);
  }, [props.open, readOnly, isCreate]);

  const handleSheetOpenChange = (next: boolean) => {
    if (!next) {
      setDeleteDialogOpen(false);
      setDuplicateDialogOpen(false);
      setStatusChanging(false);
      if (isCreate) {
        form.reset(
          emptyCreateValues(props.columns[0]?.id ?? "", {
            defaultAssigneeUserId: selfDefaultAssigneeId,
          })
        );
        setDescriptionDraftFiles([]);
      }
    }
    props.onOpenChange(next);
  };

  const handleStatusPick = async (columnId: string) => {
    if (readOnly) return;
    if (isCreate) {
      form.setValue("columnId", columnId, { shouldDirty: true, shouldValidate: true });
      return;
    }
    if (!isEdit || !editTask || columnId === editTask.columnId) return;
    if (statusChangingRef.current) return;

    const edges =
      "workflowTransitions" in props
        ? (props.workflowTransitions ?? EMPTY_WORKFLOW_TRANSITIONS)
        : EMPTY_WORKFLOW_TRANSITIONS;
    const evaluation = evaluateColumnTransition(
      editTask.columnId,
      columnId,
      edges
    );
    if (!evaluation.allowed) {
      const columnNameById = new Map(props.columns.map((c) => [c.id, c.name]));
      toast.error(formatTransitionDenial(evaluation.denial, columnNameById));
      return;
    }

    try {
      statusChangingRef.current = true;
      setStatusChanging(true);
      await props.onStatusChange(editTask, columnId);
      form.setValue("columnId", columnId);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to update status");
    } finally {
      statusChangingRef.current = false;
      setStatusChanging(false);
    }
  };

  const handleAssigneesChange = (nextIds: string[]) => {
    if (readOnly) return;
    // Strip out collaborator IDs — they are managed exclusively from COLLABORATE section
    const currentCollabIds = new Set(form.getValues("collaboratorUserIds") ?? []);
    // Always preserve any assignees that are locked by upstream contractor
    const upstreamLockedIds = (editTask?.assignees ?? [])
      .filter((a) => a.isUpstreamLocked)
      .map((a) => a.userId);
    const cleanIds = [
      ...new Set([
        ...nextIds.filter((id) => !currentCollabIds.has(id)),
        ...upstreamLockedIds,
      ]),
    ];
    form.setValue("assigneeUserIds", cleanIds, { shouldDirty: true });

    if (!isEdit || !editTask) return;

    const previous = initialEditAssigneeRef.current;
    if (assigneeSetsEqual(previous, cleanIds)) return;

    const { added } = diffAssignees(previous, cleanIds);
    if (added.length === 0) {
      // Removal-only or clear — apply immediately without reason
      void (async () => {
        try {
          props.setSubmitting(true);
          const values = { ...form.getValues(), assigneeUserIds: cleanIds };
          const stillVisible = await props.executeEditTaskPatch(editTask, values);
          if (stillVisible === false) {
            props.onAfterMutate?.();
            return;
          }
          initialEditAssigneeRef.current = cleanIds;
          toast.success(cleanIds.length === 0 ? "Assignees cleared" : "Assignees updated");
          props.onAfterMutate?.();
        } catch (e: unknown) {
          form.setValue("assigneeUserIds", previous);
          toast.error(e instanceof Error ? e.message : "Failed to update assignees");
        } finally {
          props.setSubmitting(false);
        }
      })();
      return;
    }

    pendingAssigneeIdsRef.current = cleanIds;
    setDelegationAddedNames(
      added.map(
        (id) => props.members.find((m) => m.userId === id)?.displayName ?? "Unknown"
      )
    );
    setDelegateConfirmOpen(true);
  };

  const { ref: titleRef, ...titleField } = form.register("title");

  const parseEstimatePayload = () => {
    form.clearErrors(["originalEstimate", "remainingEstimate"]);

    const originalEstimateRaw = form.getValues("originalEstimate") ?? "";
    const remainingEstimateRaw = form.getValues("remainingEstimate") ?? "";

    const originalEstimateMinutes = originalEstimateRaw.trim()
      ? parseDurationInputToMinutes(originalEstimateRaw)
      : null;
    if (originalEstimateRaw.trim() && originalEstimateMinutes == null) {
      form.setError("originalEstimate", {
        type: "manual",
        message: "Use a duration like 4h or 2h 30m.",
      });
      return null;
    }

    const remainingEstimateMinutes = remainingEstimateRaw.trim()
      ? parseDurationInputToMinutes(remainingEstimateRaw)
      : null;
    if (remainingEstimateRaw.trim() && remainingEstimateMinutes == null) {
      form.setError("remainingEstimate", {
        type: "manual",
        message: "Use a duration like 4h or 2h 30m.",
      });
      return null;
    }

    return {
      originalEstimateMinutes,
      remainingEstimateMinutes,
    };
  };

  const currentColumnName =
    props.columns.find((c) => c.id === (isEdit ? editTask?.columnId : form.watch("columnId")))?.name ?? "Task";
  const currentPriority = form.watch("priority") ?? editTask?.priority ?? "medium";

  const titleValue = form.watch("title");

  const createTitleBlock =
    isCreate && !readOnly ? (
      <EditableTaskTitle
        id={titleId}
        showLabel
        {...titleField}
        value={titleValue}
        ref={(el) => {
          titleInputRef.current = el;
          titleRef(el);
        }}
        placeholder="What needs to be done?"
        errorMessage={form.formState.errors.title?.message}
      />
    ) : null;

  // The Collaboration section: off on each task until this user turns it on there (saved per
  // user, per task); shown anyway while the task has collaborations of its own.
  // Collaboration is managed by owners and admins; members and viewers only work on the task.
  const seesCollaboration = !props.currentUserRole || canManageCollaborators(props.currentUserRole);
  const { data: userPrefs } = useUserPreferences();
  const updateUserPrefs = useUpdateUserPreferences();
  const editTaskId = isEdit && editTask ? editTask.id : null;
  const collaborationEnabled = editTaskId
    ? new Map(Object.entries(userPrefs?.task_collaboration?.enabled ?? {})).get(editTaskId) === true
    : false;
  const [onwardFor, setOnwardFor] = useState<{ taskId: string; count: number } | null>(null);
  const onwardCount = editTaskId && onwardFor?.taskId === editTaskId ? onwardFor.count : 0;
  const hasOnwardCollaborations = onwardCount > 0;
  const handleOnwardCount = useCallback(
    (count: number) => {
      if (editTaskId) setOnwardFor({ taskId: editTaskId, count });
    },
    [editTaskId]
  );
  const setCollaborationEnabled = (on: boolean) => {
    if (!editTaskId) return;
    updateUserPrefs.mutate({ patch: { task_collaboration: { enabled: { [editTaskId]: on } } }, silent: true });
  };

  const copyTaskLink = () => {
    if (!isEdit || !editTask) return;
    const boardId = props.boardId;
    const params = new URLSearchParams();
    params.set("task", editTask.id);
    if (activeTab && activeTab !== "overview") params.set("tab", activeTab);
    if (fullWindow) params.set("view", "full");
    // A collaborator's link opens its projection of the board, never the owner's real board.
    const path = collaboratorView ? `/collaborations/board/${boardId}` : `/board/${boardId}`;
    const url = `${window.location.origin}${path}?${params.toString()}`;
    void navigator.clipboard.writeText(url).then(
      () => toast.success("Link copied"),
      () => toast.error("Could not copy link")
    );
  };

  const handleUploadDescriptionAttachments = async () => {
    if (!editTask || descriptionDraftFiles.length === 0 || descriptionUploading) return;
    if (draftsHaveInvalidNames(descriptionDraftFiles)) {
      toast.error("Enter a name for each file before uploading");
      return;
    }
    try {
      setDescriptionUploading(true);
      const uploads = await uploadDescriptionFiles(editTask.id, descriptionDraftFiles);
      const patchRes = await fetch(`/api/tasks/${editTask.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ descriptionAttachments: uploads }),
      });
      const patchData = (await patchRes.json()) as { ok?: boolean; error?: string };
      if (!patchRes.ok || !patchData.ok) {
        throw new Error(patchData.error || "Failed to attach files");
      }
      setDescriptionDraftFiles([]);
      setDescriptionAttachmentsRefreshKey((k) => k + 1);
      toast.success(uploads.length === 1 ? "File uploaded" : `${uploads.length} files uploaded`);
      props.onAfterMutate?.();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setDescriptionUploading(false);
    }
  };

  const descriptionSection = (
    <section className={cn("space-y-3", highlight("description", "files"))} data-updated={highlight("description", "files") ? "true" : undefined}>
      <TaskSheetSectionLabel>Description</TaskSheetSectionLabel>
      {fieldReadOnly("description") ? (
        (editTask?.description ?? "").trim() ? (
          <RichTextContent
            value={editTask?.description}
            className="block text-sm leading-relaxed text-foreground/90"
          />
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground">No description yet.</p>
        )
      ) : (
        <AutoDescriptionField
          form={form}
          id={descId}
          search={descriptionMentionSearch}
          className="min-h-[3rem] rounded-lg border-0 bg-muted/40 px-3 py-2.5 shadow-none focus-visible:ring-1"
        />
      )}
    </section>
  );

  const attachmentsSection =
    fieldReadOnly("descriptionAttachments") && editTask ? (
      <DescriptionAttachmentsCumulative
        taskId={editTask.id}
        refreshKey={descriptionAttachmentsRefreshKey}
      />
    ) : !fieldReadOnly("descriptionAttachments") ? (
      <section className="space-y-3">
        <TaskSheetSectionLabel>Attachments</TaskSheetSectionLabel>
        <div className="space-y-2">
          <input
            ref={descriptionFileInputRef}
            type="file"
            className="sr-only"
            multiple
            onChange={(e) => {
              const list = e.target.files;
              if (!list?.length) return;
              setDescriptionDraftFiles((prev) => [
                ...prev,
                ...Array.from(list).map(createDescriptionDraft),
              ]);
              e.target.value = "";
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5"
              disabled={descriptionUploading || props.submitting}
              onClick={() => descriptionFileInputRef.current?.click()}
            >
              <Paperclip className="h-3.5 w-3.5" />
              Attach files
            </Button>
            {editTask ? (
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1.5"
                disabled={
                  descriptionDraftFiles.length === 0 ||
                  descriptionUploading ||
                  props.submitting ||
                  draftsHaveInvalidNames(descriptionDraftFiles)
                }
                loading={descriptionUploading}
                loadingText="Uploading…"
                onClick={() => void handleUploadDescriptionAttachments()}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload
              </Button>
            ) : null}
            {descriptionDraftFiles.length > 0 ? (
              <span className="text-xs text-muted-foreground">
                {editTask
                  ? `${descriptionDraftFiles.length} file(s) ready — rename if needed, then Upload`
                  : `${descriptionDraftFiles.length} file(s) — rename if needed; attached when you create the task`}
              </span>
            ) : null}
          </div>
          <StorageUploadHint />
          {descriptionDraftFiles.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {descriptionDraftFiles.map((draft, index) => {
                const nameInvalid = !isDraftNameValid(draft);
                const nameFieldId = `draft-name-${draft.id}`;
                return (
                  <li
                    key={draft.id}
                    className="rounded-md border border-border/70 bg-background px-2.5 py-2 shadow-xs"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label
                        htmlFor={nameFieldId}
                        className="text-[11px] font-medium text-muted-foreground"
                      >
                        File name
                      </label>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {draftFileTypeLabel(draft)} · {formatDraftFileSize(draft.file.size)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div
                        className={cn(
                          "flex min-w-0 flex-1 items-center gap-1 rounded-md border bg-muted/30 pl-2 pr-1.5",
                          "focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30",
                          nameInvalid && "border-destructive/60 focus-within:border-destructive"
                        )}
                      >
                        <Pencil
                          className="h-3 w-3 shrink-0 text-muted-foreground"
                          aria-hidden
                        />
                        <Input
                          id={nameFieldId}
                          value={draft.displayName}
                          disabled={descriptionUploading || props.submitting}
                          aria-label="File name"
                          aria-invalid={nameInvalid}
                          placeholder="Enter a clear file name"
                          className={cn(
                            "h-8 min-w-0 flex-1 border-0 bg-transparent px-1.5 text-sm shadow-none",
                            "focus-visible:border-transparent focus-visible:ring-0"
                          )}
                          onChange={(e) => {
                            const next = sanitizeStem(e.target.value, draft.extension);
                            setDescriptionDraftFiles((prev) =>
                              prev.map((d) =>
                                d.id === draft.id ? { ...d, displayName: next } : d
                              )
                            );
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.preventDefault();
                          }}
                        />
                        {draft.extension ? (
                          <span className="shrink-0 select-none rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                            {draft.extension}
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                        disabled={descriptionUploading || props.submitting}
                        onClick={() =>
                          setDescriptionDraftFiles((prev) =>
                            prev.filter((d) => d.id !== draft.id)
                          )
                        }
                        aria-label={`Remove ${finalDraftFileName(draft)}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {nameInvalid ? (
                      <p className="mt-1 text-[11px] text-destructive">Name required</p>
                    ) : index === 0 ? (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Edit the name above before uploading
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {editTask ? (
            <DescriptionAttachmentsCumulative
              taskId={editTask.id}
              refreshKey={descriptionAttachmentsRefreshKey}
              canRemove
            />
          ) : null}
        </div>
      </section>
    ) : null;

  const boardDisplayName = isEdit ? props.boardName : undefined;
  const statusColumnId = isEdit
    ? (editTask?.columnId ?? form.watch("columnId"))
    : form.watch("columnId");
  const formColumnName =
    props.columns.find((c) => c.id === statusColumnId)?.name ?? currentColumnName;

  const workflowTransitions: TransitionEdge[] =
    isEdit && "workflowTransitions" in props
      ? (props.workflowTransitions ?? EMPTY_WORKFLOW_TRANSITIONS)
      : EMPTY_WORKFLOW_TRANSITIONS;

  const statusOptions: StatusOption[] = useMemo(() => {
    const columnNameById = new Map(props.columns.map((c) => [c.id, c.name]));
    const fromColumnId = statusColumnId;

    return props.columns.map((column) => {
      if (!isEdit || !fromColumnId) {
        return { id: column.id, name: column.name, selectable: true };
      }

      if (column.id === fromColumnId) {
        return { id: column.id, name: column.name, selectable: false };
      }

      const result = evaluateColumnTransition(
        fromColumnId,
        column.id,
        workflowTransitions
      );

      if (result.allowed) {
        return { id: column.id, name: column.name, selectable: true };
      }

      return {
        id: column.id,
        name: column.name,
        selectable: false,
        blockedReason: formatTransitionDenial(result.denial, columnNameById),
      };
    });
  }, [isEdit, props.columns, statusColumnId, workflowTransitions]);

  const hasBlockedStatuses = statusOptions.some((o) => Boolean(o.blockedReason));

  const showMoveToBoard =
    isEdit &&
    canManageTask &&
    // A collaboration task stays on its collaboration board (the server refuses the move too).
    !props.isCollaborationTask &&
    Boolean(props.onMoveToBoard) &&
    (Boolean(editTask?.completedAt) ||
      isDoneColumnKind(props.columns.find((c) => c.id === statusColumnId)?.columnKind));

  const statusPicker = (
    <div className="space-y-2">
      {/* Status follows its own permission: collaborators and delegates may usually change it */}
      {!fieldReadOnly("columnId") ? (
        <div className="space-y-1.5">
          <TaskStatusPicker
            id={columnFieldId}
            options={statusOptions}
            value={statusColumnId}
            disabled={props.submitting}
            busy={statusChanging}
            onChange={(columnId) => void handleStatusPick(columnId)}
          />
          {isEdit ? (
            <p className="text-[10px] text-muted-foreground">
              {hasBlockedStatuses
                ? "Only allowed next statuses can be selected."
                : "Click a status to move the task immediately."}
            </p>
          ) : null}
          {form.formState.errors.columnId && (
            <p className="text-xs text-red-500">{form.formState.errors.columnId.message}</p>
          )}
        </div>
      ) : (
        <StatusChip label={formColumnName} />
      )}
      {showMoveToBoard ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          disabled={props.submitting}
          onClick={() => props.onMoveToBoard?.()}
        >
          <FolderInput className="h-4 w-4" />
          Move to another board
        </Button>
      ) : null}
    </div>
  );

  // Collaborator selections — declared before overviewRail so the Assignees section can reference them
  const rawCollaboratorIds =
    form.watch("collaboratorUserIds") ??
    (editTask?.collaborators ?? []).map((c) => c.userId);

  const selectedCollaboratorIds = useMemo(() => {
    if (isCollaborator) {
      return rawCollaboratorIds.filter(
        (id) => id !== props.currentUserId && id !== props.delegatorInfo?.userId
      );
    }
    return rawCollaboratorIds;
  }, [isCollaborator, props.currentUserId, props.delegatorInfo?.userId, rawCollaboratorIds]);

  const selectedCollaborators: TaskCollaboratorDTO[] = useMemo(() => {
    const list = [...(props.collaboratorList ?? []), ...invitedCollaborators];
    const fromList = list.filter((c) => selectedCollaboratorIds.includes(c.userId));
    const knownFromTask = (editTask?.collaborators ?? []).filter(
      (c) =>
        selectedCollaboratorIds.includes(c.userId) &&
        !fromList.some((f) => f.userId === c.userId)
    );
    const merged = [...fromList, ...knownFromTask].filter(
      (c) =>
        c.userId !== props.currentUserId &&
        (!props.delegatorInfo || c.userId !== props.delegatorInfo.userId)
    );

    const dedupedMap = new Map<string, TaskCollaboratorDTO>();
    for (const c of merged) {
      const emailKey = c.email?.toLowerCase().trim();
      const key = emailKey || c.userId;
      if (dedupedMap.has(key)) {
        const existing = dedupedMap.get(key)!;
        if (existing.isPending && !c.isPending) {
          dedupedMap.set(key, {
            userId: c.userId,
            displayName: c.displayName,
            avatarUrl: c.avatarUrl ?? null,
            email: c.email ?? null,
            phoneNumber: c.phoneNumber ?? null,
            isPending: "isPending" in c ? Boolean(c.isPending) : false,
            notes: "notes" in c && typeof c.notes === "string" ? c.notes : null,
          });
        }
      } else {
        dedupedMap.set(key, {
          userId: c.userId,
          displayName: c.displayName,
          avatarUrl: c.avatarUrl ?? null,
          email: c.email ?? null,
          phoneNumber: c.phoneNumber ?? null,
          isPending: "isPending" in c ? Boolean(c.isPending) : false,
          notes: "notes" in c && typeof c.notes === "string" ? c.notes : null,
        });
      }
    }
    return Array.from(dedupedMap.values());
  }, [
    selectedCollaboratorIds,
    props.collaboratorList,
    invitedCollaborators,
    editTask?.collaborators,
    props.currentUserId,
    props.delegatorInfo,
  ]);

  const combinedMembers = useMemo(() => {
    const list = [...props.members];
    // Include all assignees present on this task so they display with avatars and lock states
    if (editTask?.assignees) {
      for (const a of editTask.assignees) {
        if (!list.some((m) => m.userId === a.userId)) {
          list.push({
            userId: a.userId,
            displayName: a.displayName ?? "Unknown",
            avatarUrl: a.avatarUrl ?? null,
          });
        }
      }
    }
    return list;
  }, [props.members, editTask?.assignees]);

  const upstreamLockedUserIds = useMemo(() => {
    if (!editTask?.assignees) return [];
    return editTask.assignees
      .filter((a) => a.isUpstreamLocked)
      .map((a) => a.userId);
  }, [editTask?.assignees]);

  const lockedMembers = useMemo(() => {
    if (!editTask?.assignees) return [];
    return editTask.assignees
      .filter((a) => a.isUpstreamLocked)
      .map((a) => ({
        userId: a.userId,
        displayName: a.displayName ?? "Unknown",
        avatarUrl: a.avatarUrl ?? null,
        sourceOrgName: (a as any).sourceOrgName || props.boardOrgName || "Partner",
      }));
  }, [editTask?.assignees, props.boardOrgName]);

  const overviewRail = (
    <div
      className={
        panel
          ? "space-y-5 @lg:grid @lg:grid-cols-2 @lg:items-start @lg:gap-x-6 @lg:gap-y-3 @lg:space-y-0"
          : "space-y-5"
      }
    >
      <section className={panel ? "@lg:col-span-2" : undefined}>
        <RailSectionHeading>Status</RailSectionHeading>
        {statusPicker}
      </section>

      <section>
        <RailSectionHeading>Properties</RailSectionHeading>
        <PropertyRow label="Priority" className={highlight("priority")}>
          {fieldReadOnly("priority") ? (
            <PriorityChip priority={editTask?.priority} />
          ) : (
            <Select
              value={form.watch("priority") ?? "medium"}
              onValueChange={(v) => form.setValue("priority", v as TaskFormValues["priority"])}
            >
              <SelectTrigger id={priorityId} className={propertyFieldClass}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="low">Low</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="urgent">Urgent</SelectItem>
              </SelectContent>
            </Select>
          )}
        </PropertyRow>

        <PropertyRow label="Assignees">
          {readOnly || (editableSet !== null && !editableSet.has("assigneeUserIds")) ? (
            <p className="pt-1.5 text-sm font-medium">
              {(editTask?.assignees ?? []).length > 0
                ? (editTask?.assignees ?? [])
                    .map((a) => a.displayName ?? "Unknown")
                    .join(", ")
                : "Unassigned"}
            </p>
          ) : (
            <div className="space-y-1">
              <MultiAssigneePicker
                id={assigneeId}
                value={form.watch("assigneeUserIds") ?? []}
                onChange={handleAssigneesChange}
                members={combinedMembers}
                lockedUserIds={upstreamLockedUserIds}
                lockedMembers={lockedMembers}
                upstreamLockedUserIds={upstreamLockedUserIds}
                placeholder="Add assignees"
                showChips
              />
              {isEdit ? (
                <p className="text-[10px] text-muted-foreground">
                  Adding assignees asks for a short handoff note.
                </p>
              ) : null}
              {restrictedToAssigned &&
              props.currentUserId &&
              !(form.watch("assigneeUserIds") ?? []).includes(props.currentUserId) ? (
                <p className="text-[10px] text-amber-700 dark:text-amber-400">
                  You won&apos;t see this task after saving because it won&apos;t be assigned to you.
                </p>
              ) : null}
            </div>
          )}
        </PropertyRow>

        <PropertyRow label="Due date" className={highlight("dueDate")}>
          {fieldReadOnly("dueDate") ? (
            <p className="pt-1.5 text-sm font-medium">
              {editTask?.dueDate ? new Date(editTask.dueDate).toLocaleDateString() : "—"}
            </p>
          ) : (
            <Input
              id={dueId}
              type="date"
              {...form.register("dueDate")}
              className={propertyFieldClass}
            />
          )}
        </PropertyRow>

        {isEdit &&
        props.mode === "edit" &&
        props.canAccessFileExplorer &&
        props.boardOrgId &&
        (form.watch("customerIds") ?? (editTask?.customers ?? []).map((c) => c.id)).length >
          0 ? (
          <PropertyRow label="File Explorer">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 px-2"
              disabled={browseFilesBusy}
              onClick={async () => {
                const orgId = props.boardOrgId!;
                const taskId = editTask!.id;
                const workspaceId = props.boardWorkspaceId;
                const ids =
                  form.getValues("customerIds") ??
                  (editTask?.customers ?? []).map((c) => c.id);
                if (ids.length > 1) {
                  setBrowseCustomerPickerOpen(true);
                  return;
                }
                setBrowseFilesBusy(true);
                try {
                  const sp = new URLSearchParams({ taskId });
                  if (ids[0]) sp.set("customerId", ids[0]);
                  const res = await fetch(
                    `${API.ORG_FILES_TASK_BROWSE_TARGET(orgId)}?${sp}`,
                    { credentials: "include" }
                  );
                  const json = await res.json();
                  if (!res.ok || !json.ok) {
                    toast.error(json.error || "Could not open File Explorer");
                    return;
                  }
                  const qs = new URLSearchParams({ taskId });
                  if (workspaceId) qs.set("workspaceId", workspaceId);
                  router.push(
                    `/files/customers/${json.customerId}/fy/${json.fyKey}?${qs}`
                  );
                } catch {
                  toast.error("Could not open File Explorer");
                } finally {
                  setBrowseFilesBusy(false);
                }
              }}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Browse files
            </Button>
          </PropertyRow>
        ) : null}
      </section>

      <section>
        <RailSectionHeading>Estimates</RailSectionHeading>
        <PropertyRow label="Original">
          {fieldReadOnly("originalEstimateMinutes") ? (
            <p className="pt-1.5 text-sm font-medium">
              {editTask?.originalEstimateMinutes
                ? formatDurationShort(editTask.originalEstimateMinutes)
                : "—"}
            </p>
          ) : (
            <div className="space-y-1">
              <Input
                id={originalEstimateId}
                placeholder="e.g. 8h"
                className={propertyFieldClass}
                {...form.register("originalEstimate")}
              />
              {form.formState.errors.originalEstimate && (
                <p className="text-xs text-red-500">{form.formState.errors.originalEstimate.message}</p>
              )}
            </div>
          )}
        </PropertyRow>
        <PropertyRow label="Remaining">
          {fieldReadOnly("remainingEstimateMinutes") ? (
            <p className="pt-1.5 text-sm font-medium">
              {editTask?.remainingEstimateMinutes
                ? formatDurationShort(editTask.remainingEstimateMinutes)
                : "—"}
            </p>
          ) : (
            <div className="space-y-1">
              <Input
                id={remainingEstimateId}
                placeholder="e.g. 4h"
                className={propertyFieldClass}
                {...form.register("remainingEstimate")}
              />
              {form.formState.errors.remainingEstimate && (
                <p className="text-xs text-red-500">{form.formState.errors.remainingEstimate.message}</p>
              )}
            </div>
          )}
        </PropertyRow>
        {isEdit && editTask && canManageTask ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mt-2 w-full"
            onClick={() => setActiveTab("time")}
          >
            Log time
          </Button>
        ) : null}
      </section>
    </div>
  );

  const recurrenceCreateBlock =
    isCreate && !readOnly ? (
      <Collapsible
        open={Boolean(form.watch("repeatEnabled"))}
        onOpenChange={(open) => {
          form.setValue("repeatEnabled", open);
          if (!open) {
            form.setValue("recurrenceConfig", null);
          } else {
            form.setValue("recurrenceConfig", { interval: 1 });
          }
        }}
      >
        <div className="rounded-lg bg-muted/35 p-3">
          <div className="flex items-center gap-2">
            <Checkbox
              id={repeatCheckboxId}
              checked={form.watch("repeatEnabled") ?? false}
              onCheckedChange={(checked) => {
                const on = !!checked;
                form.setValue("repeatEnabled", on);
                if (!on) {
                  form.setValue("recurrenceConfig", null);
                } else {
                  form.setValue("recurrenceConfig", { interval: 1 });
                }
              }}
            />
            <CollapsibleTrigger asChild>
              <button type="button" className="flex flex-1 items-center gap-2 text-left text-sm font-medium">
                <Repeat className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span>Repeat this task</span>
                <ChevronDown
                  className={cn(
                    "ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                    form.watch("repeatEnabled") && "rotate-180"
                  )}
                />
              </button>
            </CollapsibleTrigger>
          </div>
          <CollapsibleContent className="pt-3 data-[state=closed]:animate-none">
            <RecurrenceFields
              form={form}
              showMinuteRecurrence={process.env.NODE_ENV === "development"}
            />
          </CollapsibleContent>
        </div>
      </Collapsible>
    ) : null;

  const editRecurrenceNotice =
    isEdit && editTask && (editTask.recurrenceType || editTask.recurrenceTemplateId) ? (
      <div className="flex items-start gap-2 border-l-2 border-primary/40 bg-muted/30 py-2 pl-3 pr-2 text-sm text-muted-foreground">
        <Repeat className="mt-0.5 h-4 w-4 shrink-0 text-primary/70" />
        <span>
          {editTask.recurrenceTemplateId
            ? "This task is an instance of a recurring task."
            : `Repeats ${editTask.recurrenceType}. Recurrence cannot be edited.`}
        </span>
      </div>
    ) : null;

  // isCollaborator is derived near readOnly above; referenced here for clarity

  const selectedCustomerIds =
    form.watch("customerIds") ?? (editTask?.customers ?? []).map((c) => c.id);
  const rawCustomerList = props.customerList ?? [];
  const taskCustomers = editTask?.customers ?? [];
  const selectedCustomers: CustomerLite[] = rawCustomerList
    .filter((c) => selectedCustomerIds.includes(c.id))
    .concat(
      taskCustomers
        .filter((c) => selectedCustomerIds.includes(c.id) && !rawCustomerList.some((r) => r.id === c.id))
        .map((c) => ({
          id: c.id,
          customerName: c.customerName,
          companyName: c.companyName ?? null,
          email: c.email ?? "",
          phoneNumber: c.phoneNumber ?? "",
          gstin: c.gstin ?? null,
        }))
    );

  const delegatingOrgName =
    props.delegatorInfo?.orgName ||
    props.delegatorInfo?.displayName ||
    props.boardOrgName ||
    props.workspaceName ||
    "Contractor";

  const delegatorCustomer: CustomerLite[] = [
    {
      id: "delegator-org",
      customerName: props.delegatorInfo?.displayName || delegatingOrgName,
      companyName: delegatingOrgName,
      email: props.delegatorInfo?.email ?? "",
      phoneNumber: props.delegatorInfo?.phoneNumber ?? "",
      gstin: null,
    },
  ];

  // For any collaborator (Contractor 2, Contractor 3, ... Contractor N):
  // The customer is ALWAYS the delegating contractor/organization who assigned the task to them!
  // Collaborators never see the upstream creator's actual client customers.
  const displayCustomers: CustomerLite[] = isCollaborator
    ? delegatorCustomer
    : selectedCustomers.length > 0
      ? selectedCustomers
      : taskCustomers.length > 0
        ? taskCustomers.map((c) => ({
            id: c.id,
            customerName: c.customerName,
            companyName: c.companyName ?? null,
            email: c.email ?? "",
            phoneNumber: c.phoneNumber ?? "",
            gstin: c.gstin ?? null,
          }))
        : [];

  const canViewSheetCredentials =
    !isCollaborator &&
    !(props.mode === "edit" && Boolean(props.collaboratorView)) &&
    Boolean(props.boardOrgId) &&
    canViewCredentials(props.currentUserRole);
  const canEditSheetCredentials =
    canViewSheetCredentials && canManageCredentials(props.currentUserRole);

  const customerSection = (
    <TaskCustomersSection
      customers={displayCustomers}
      upstreamOrganization={props.mode === "edit" ? props.upstreamCustomer ?? null : null}
      onViewCustomer={isCollaborator ? undefined : setViewCustomerId}
      onOpenCredentials={canViewSheetCredentials ? setCredentialsCustomerId : undefined}
      picker={
        fieldReadOnly("customerIds") ? undefined : (
          <MultiCustomerPicker
            id={customerFieldId}
            value={selectedCustomerIds}
            onChange={(customerIds) => form.setValue("customerIds", customerIds)}
            customers={props.customerList}
            onAddCustomer={canCreateCustomer ? () => setCustomerDialogOpen(true) : undefined}
            placeholder="Add customers"
            showChips
            popoverClassName="w-80"
          />
        )
      }
    />
  );

  // (selectedCollaboratorIds and selectedCollaborators are declared above, before overviewRail)

  const handleCollaboratorChange = (userIds: string[]) => {
    if (readOnly) return;
    const currentAssigneeIds = form.getValues("assigneeUserIds") ?? [];
    const removedIds = new Set(
      selectedCollaboratorIds.filter((id) => !userIds.includes(id))
    );
    const nextAssigneeIds = currentAssigneeIds.filter((id) => !removedIds.has(id));

    form.setValue("collaboratorUserIds", userIds, {
      shouldDirty: true,
      shouldValidate: true,
    });
    form.setValue("assigneeUserIds", nextAssigneeIds, {
      shouldDirty: true,
    });

    if (!isEdit || !editTask) return;
    void (async () => {
      try {
        props.setSubmitting(true);
        const values = {
          ...form.getValues(),
          collaboratorUserIds: userIds,
          assigneeUserIds: nextAssigneeIds,
        };
        await props.executeEditTaskPatch(editTask, values);
        toast.success(userIds.length === 0 ? "Collaborator removed" : "Collaborator updated");
        props.onAfterMutate?.();
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : "Failed to update collaborator");
      } finally {
        props.setSubmitting(false);
      }
    })();
  };

  const canEditCollaborators =
    !readOnly &&
    (!props.currentUserRole ||
      canManageCollaborators(props.currentUserRole) ||
      isCollaboratorRole(props.currentUserRole));

  // Phase 5 Architecture Convergence:
  // task_delegations is the ONLY canonical model for task delegation.
  // Legacy collaborator picker is hidden from new workflows so users have ONE canonical delegation experience: TaskDelegationManager.
  // Historical legacy collaborators are retained for view-only reference on existing records.
  const showCollaboratorSection = selectedCollaborators.length > 0;

  const collaboratorSection = showCollaboratorSection ? (
    <TaskCollaboratorsSection
      collaborators={selectedCollaborators}
      picker={undefined}
    />
  ) : null;

  const overviewMainColumn = (
    <>
      {createTitleBlock}
      {isEdit && editTask ? (
        <CollaborationUpdateNotice
          taskId={editTask.id}
          refreshKey={`${editTask.updatedAt ?? ""}:${descriptionAttachmentsRefreshKey}`}
          onFields={setUpdatedFields}
          onChanged={() => props.onAfterMutate?.()}
        />
      ) : null}
      {isEdit && props.collaborationRecord ? (
        <div
          className="flex items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-sm"
          role="note"
          data-testid="collaboration-record-notice"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0">
            <p className="font-medium text-foreground">
              Stopped{props.collaborationRecord.endedByOrgName ? ` by ${props.collaborationRecord.endedByOrgName}` : ""}
              {props.collaborationRecord.endedAt ? ` on ${props.collaborationRecord.endedAt.slice(0, 10)}` : ""}
            </p>
            {props.collaborationRecord.reason ? (
              <p className="text-muted-foreground">Reason: {props.collaborationRecord.reason}</p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              This collaboration is kept as a read-only record: its brief, conversation, files and your time.
            </p>
          </div>
        </div>
      ) : null}
      {/* A collaboration task's customer is the delegating organization itself: its own side has
          nothing to show here (the partner still sees that organization as its customer card). */}
      {isEdit && props.isCollaborationTask && !props.upstreamCustomer ? null : customerSection}
      {collaboratorSection}
      {isEdit && editTask && seesCollaboration ? (
        <TaskDelegationManager
          taskId={editTask.id}
          readOnly={readOnly}
          onDelegationChange={props.onAfterMutate}
          showOnward={collaborationEnabled}
          onOnwardCountChange={handleOnwardCount}
        />
      ) : null}
      {descriptionSection}
      {recurrenceCreateBlock}
      {editRecurrenceNotice}
      {isEdit && editTask ? (
        <div className="border-t border-border/60 pt-5">
          <TaskConversationPanel
            taskId={editTask.id}
            readOnly={readOnly}
            currentUserId={props.currentUserId}
            canManageWorkspace={Boolean(props.canManageWorkspace)}
            showSectionLabel
            autoFocusComposer={pendingCommentFocus}
            onAutoFocusConsumed={() => {
              setPendingCommentFocus(false);
              if (isEdit) props.onFocusCommentsConsumed?.();
            }}
            onMessageCountChange={(count) => {
              props.onCommentCountChange?.(editTask.id, count);
            }}
            focusMessageId={isEdit ? props.focusMessageId : undefined}
          />
        </div>
      ) : null}
      {attachmentsSection ? (
        <div
          className={
            !readOnly && isEdit && editTask ? "border-t border-border/60 pt-5" : undefined
          }
        >
          {attachmentsSection}
        </div>
      ) : null}
    </>
  );

  // Content beside the properties rail on a wide screen. In a panel (a split-view column) the
  // choice follows the column's own width instead of the screen's: a narrow column gets one
  // scrolling stack, properties first (compact), then the content.
  const overviewLayout = panel ? (
    <div className="flex min-h-0 flex-1 flex-col @4xl:flex-row">
      <div className="min-h-0 flex-1 space-y-5 px-5 py-4 @4xl:min-w-0 @4xl:overflow-y-auto @4xl:overscroll-contain">
        {overviewMainColumn}
      </div>
      <aside className="@container order-first min-w-0 shrink-0 overflow-x-hidden border-b bg-muted/20 px-4 py-4 @4xl:order-none @4xl:w-[340px] @4xl:overflow-y-auto @4xl:border-b-0 @4xl:border-l @4xl:px-5">
        {overviewRail}
      </aside>
    </div>
  ) : (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4 lg:min-w-0">
        {overviewMainColumn}
      </div>
      <aside className={cn(
        "min-w-0 shrink-0 overflow-x-hidden border-t px-4 py-4 lg:overflow-y-auto lg:border-l lg:border-t-0 lg:bg-muted/20 lg:px-5",
        "lg:transition-[width] lg:duration-300 lg:ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:lg:transition-none",
        fullWindow ? "lg:w-[380px]" : "lg:w-[340px]"
      )}>
        {overviewRail}
      </aside>
    </div>
  );
  const overviewTabClass = panel
    ? "mt-0 min-h-0 flex-1 overflow-y-auto overscroll-contain data-[state=inactive]:hidden @4xl:flex @4xl:flex-col @4xl:overflow-hidden"
    : "mt-0 min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden lg:flex lg:flex-col lg:overflow-hidden";

  const timeTabLayout =
    isEdit && editTask && showTime ? (
      <div className="px-4 py-4">
        <TaskWorklogPanel
          task={editTask}
          readOnly={!canLogTime}
          onSummaryChange={(summary) => props.onTaskTimeSummaryChange?.(editTask.id, summary)}
        />
      </div>
    ) : null;

  const headerTitle = isCreate ? "Create task" : form.watch("title") || editTask?.title || "Task";

  const tabBar = (
    <div className="shrink-0 px-4">
      <TabsList className={taskSheetTabsListClass}>
        <TabsTrigger value="overview" className={taskSheetTabTriggerClass}>
          Overview
        </TabsTrigger>
        {showTime ? (
          <TabsTrigger value="time" className={taskSheetTabTriggerClass}>
            Time
          </TabsTrigger>
        ) : null}
        <TabsTrigger value="activity" className={taskSheetTabTriggerClass}>
          Activity
        </TabsTrigger>
        <TabsTrigger value="escalate" className={cn(taskSheetTabTriggerClass, "relative flex items-center gap-1.5")}>
          <span>Escalate</span>
          {editTask?.isEscalationRecipient && (
            <span
              className="inline-flex h-2 w-2 rounded-full bg-rose-500 animate-pulse ring-2 ring-rose-500/20"
              title="Escalated to you"
            />
          )}
        </TabsTrigger>
      </TabsList>
    </div>
  );

  // The task itself: the same in the slide-over sheet and in a split-view column.
  const sheetBody = (
    <>
          <SheetHeader className="shrink-0 space-y-2 border-b bg-muted/15 px-5 py-3 text-left">
            <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
              <div className={cn("min-w-0 flex-1 space-y-1.5", highlight("title"))}>
                {isCreate || fieldReadOnly("title") ? (
                  <Title className="text-left text-xl font-semibold leading-snug tracking-tight">
                    {headerTitle}
                  </Title>
                ) : (
                  <>
                    <Title className="sr-only">Edit task</Title>
                    <Description className="sr-only">
                      Update title, status, assignee, due date, and other task details.
                    </Description>
                    <EditableTaskTitle
                      id={titleId}
                      {...titleField}
                      value={titleValue}
                      ref={(el) => {
                        titleInputRef.current = el;
                        titleRef(el);
                      }}
                      placeholder="Task title"
                      errorMessage={form.formState.errors.title?.message}
                    />
                  </>
                )}
                {isEdit && editTask ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs text-muted-foreground">
                      {isDelegatedTask && (
                        <>
                          <span className="font-semibold text-primary">
                            Delegated from{" "}
                            {editTask.delegatedFromOrgName ||
                              props.boardOrgName ||
                              props.delegatorInfo?.orgName ||
                              "Partner"}
                          </span>
                          <span className="mx-1.5 text-muted-foreground/70" aria-hidden>
                            ›
                          </span>
                        </>
                      )}
                      <span className="font-medium text-foreground/80">{boardDisplayName}</span>
                      <span className="mx-1.5 text-muted-foreground/70" aria-hidden>
                        ›
                      </span>
                      <span>{formColumnName}</span>
                    </p>
                    <PriorityChip priority={currentPriority} />
                    <span className="text-[10px] tabular-nums text-muted-foreground">
                      {editTask.id.slice(0, 8).toUpperCase()}
                    </span>
                  </div>
                ) : null}
                {!fieldReadOnly("title") && form.formState.errors.title && !isCreate && (
                  <p className="text-xs text-red-500">{form.formState.errors.title.message}</p>
                )}
              </div>
              {isEdit && editTask ? (
                <div className="flex shrink-0 flex-wrap items-center gap-1">
                  {!props.collaborationRecord && seesCollaboration ? (
                    <button
                      type="button"
                      aria-pressed={collaborationEnabled || hasOnwardCollaborations}
                      disabled={hasOnwardCollaborations}
                      onClick={() => setCollaborationEnabled(!collaborationEnabled)}
                      title={
                        hasOnwardCollaborations
                          ? "This task has collaborations, so they are always shown"
                          : collaborationEnabled
                            ? "Hide collaboration on this task"
                            : "Collaborate with another organization on this task"
                      }
                      data-testid="task-collaboration-toggle"
                      className={cn(
                        "mr-1 inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                        collaborationEnabled || hasOnwardCollaborations
                          ? "border-primary bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 disabled:hover:bg-primary"
                          : "border-border bg-transparent text-muted-foreground hover:border-primary/50 hover:bg-primary/5 hover:text-foreground"
                      )}
                    >
                      <Handshake className="h-3.5 w-3.5" />
                      {collaborationEnabled || hasOnwardCollaborations ? "Collaborating" : "Collaborate"}
                      {hasOnwardCollaborations ? (
                        <span className="ml-0.5 rounded-full bg-primary-foreground/20 px-1.5 text-[10px] tabular-nums">
                          {onwardCount}
                        </span>
                      ) : collaborationEnabled ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : null}
                    </button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1.5 text-muted-foreground"
                    onClick={copyTaskLink}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Copy link
                  </Button>
                  {!panel && <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1.5 text-muted-foreground"
                    aria-label={fullWindow ? "Back to board" : "Open task in full window"}
                    onClick={() => props.onFullWindowChange?.(!fullWindow)}
                  >
                    {fullWindow ? (
                      <>
                        <Minimize2 className="h-3.5 w-3.5" />
                        Back to board
                      </>
                    ) : (
                      <>
                        <Maximize2 className="h-3.5 w-3.5" />
                        Full window
                      </>
                    )}
                  </Button>}
                </div>
              ) : null}
            </div>
          </SheetHeader>

          {readOnly && editTask ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <Tabs
                value={activeTab}
                onValueChange={(v) => handleTabChange(v as TaskSheetTab)}
                className="flex min-h-0 flex-1 flex-col gap-0"
              >
                {tabBar}
                <TabsContent
                  value="overview"
                  className={overviewTabClass}
                >
                  {overviewLayout}
                </TabsContent>
                <TabsContent
                  value="time"
                  className="mt-0 min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden"
                >
                  {timeTabLayout}
                </TabsContent>
                <TabsContent
                  value="activity"
                  className="mt-0 min-h-0 flex-1 overflow-y-auto px-5 py-5 data-[state=inactive]:hidden"
                >
                  <TaskActivityTimeline
                    taskId={editTask.id}
                    refreshKey={descriptionAttachmentsRefreshKey}
                  />
                </TabsContent>
                <TabsContent
                  value="escalate"
                  className="mt-0 min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden"
                >
                  <TaskEscalatePanel
                    task={editTask}
                    currentUserId={props.currentUserId}
                    onEscalated={() => props.onAfterMutate?.()}
                  />
                </TabsContent>
              </Tabs>
              <SheetFooter className="shrink-0 border-t bg-background/80">
                <Button type="button" variant="outline" onClick={() => props.onOpenChange(false)}>
                  Close
                </Button>
              </SheetFooter>
            </div>
          ) : (
            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={form.handleSubmit(async (values) => {
                const estimatePayload = parseEstimatePayload();
                if (!estimatePayload) return;

                if (
                  descriptionDraftFiles.length > 0 &&
                  draftsHaveInvalidNames(descriptionDraftFiles)
                ) {
                  toast.error("Enter a name for each file before uploading");
                  return;
                }

                if (isCreate) {
                  try {
                    props.setSubmitting(true);
                    const hasRecurrence = Boolean(values.repeatEnabled && values.recurrenceType);
                    const recurrencePayload = hasRecurrence
                      ? {
                          recurrenceType: values.recurrenceType,
                          recurrenceConfig: {
                            interval: values.recurrenceConfig?.interval ?? 1,
                            daysOfWeek: values.recurrenceConfig?.daysOfWeek,
                            dayOfMonth: values.recurrenceConfig?.dayOfMonth,
                            endDate: values.recurrenceConfig?.endDate,
                          },
                        }
                      : {};
                    const res = await fetch("/api/tasks", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        boardId: props.boardId,
                        ...(props.boardOrgId ? { orgId: props.boardOrgId } : {}),
                        workspaceId: props.boardWorkspaceId,
                        columnId: values.columnId,
                        title: values.title,
                        description: values.description || null,
                        priority: values.priority ?? "medium",
                        assigneeUserIds: values.assigneeUserIds ?? [],
                        customerIds: (values.customerIds ?? []).filter((id) =>
                          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
                        ),
                        dueDate: values.dueDate || null,
                        originalEstimateMinutes: estimatePayload.originalEstimateMinutes,
                        remainingEstimateMinutes: estimatePayload.remainingEstimateMinutes,
                        ...recurrencePayload,
                      }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.ok) throw new Error(data.error || "Failed to create task");
                    const raw = data.task as {
                      id: string;
                      title: string;
                      description?: string | null;
                      columnId: string;
                      position?: number;
                      priority?: string;
                      assigneeUserIds?: string[];
                      dueDate?: string | null;
                      originalEstimateMinutes?: number | null;
                      remainingEstimateMinutes?: number | null;
                      recurrenceType?: string | null;
                      recurrenceConfig?: Record<string, unknown> | null;
                      recurrenceTemplateId?: string | null;
                    };
                    const assigneeIds = raw.assigneeUserIds ?? values.assigneeUserIds ?? [];
                    const assignees = props.members
                      .filter((m) => assigneeIds.includes(m.userId))
                      .map((m) => ({
                        userId: m.userId,
                        displayName: m.displayName,
                        avatarUrl: m.avatarUrl,
                      }));
                    const linkedCustomers = props.customerList.filter((c) =>
                      (values.customerIds ?? []).includes(c.id)
                    );
                    const linkedCollaborators = (props.collaboratorList ?? []).filter((c) =>
                      (values.collaboratorUserIds ?? []).includes(c.userId)
                    );
                    const task: TaskDTO = {
                      ...raw,
                      priority: (raw.priority as TaskDTO["priority"]) ?? "medium",
                      assignees,
                      collaborators: linkedCollaborators.map((c) => ({
                        userId: c.userId,
                        displayName: c.displayName,
                        email: c.email,
                        avatarUrl: c.avatarUrl ?? null,
                        phoneNumber: c.phoneNumber ?? null,
                      })),
                      customers: linkedCustomers.map((c) => ({
                        id: c.id,
                        customerName: c.customerName,
                        phoneNumber: c.phoneNumber,
                      })),
                      originalEstimateMinutes: raw.originalEstimateMinutes ?? null,
                      remainingEstimateMinutes: raw.remainingEstimateMinutes ?? null,
                      loggedMinutes: 0,
                      worklogCount: 0,
                      recurrenceType: raw.recurrenceType ?? null,
                      recurrenceConfig: raw.recurrenceConfig ?? null,
                      recurrenceTemplateId: raw.recurrenceTemplateId ?? null,
                    };
                    if (descriptionDraftFiles.length > 0) {
                      const uploads = await uploadDescriptionFiles(raw.id, descriptionDraftFiles);
                      const patchRes = await fetch(`/api/tasks/${raw.id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ descriptionAttachments: uploads }),
                      });
                      const patchData = await patchRes.json();
                      if (!patchRes.ok || !patchData.ok) {
                        throw new Error(
                          (patchData as { error?: string }).error || "Failed to attach files"
                        );
                      }
                    }
                    setDescriptionDraftFiles([]);
                    props.onTaskCreated(task);
                    toast.success("Task created");
                    props.onOpenChange(false);
                    form.reset(
                      emptyCreateValues(props.columns[0]?.id ?? "", {
                        defaultAssigneeUserId: selfDefaultAssigneeId,
                      })
                    );
                    props.onAfterMutate?.();
                  } catch (e: unknown) {
                    toast.error(e instanceof Error ? e.message : "Error creating task");
                  } finally {
                    props.setSubmitting(false);
                  }
                  return;
                }

                if (!editTask) return;
                try {
                  props.setSubmitting(true);
                  let descUploads: DelegationUploadedFile[] | undefined;
                  if (descriptionDraftFiles.length > 0) {
                    descUploads = await uploadDescriptionFiles(editTask.id, descriptionDraftFiles);
                  }
                  const stillVisible = await props.executeEditTaskPatch(
                    editTask,
                    {
                      ...values,
                      originalEstimate: values.originalEstimate ?? "",
                      remainingEstimate: values.remainingEstimate ?? "",
                    },
                    undefined,
                    descUploads
                  );
                  if (descUploads && descUploads.length > 0) {
                    setDescriptionAttachmentsRefreshKey((k) => k + 1);
                  }
                  setDescriptionDraftFiles([]);
                  if (stillVisible !== false) {
                    toast.success("Task saved");
                  }
                  props.onAfterMutate?.();
                } catch (e: unknown) {
                  toast.error(e instanceof Error ? e.message : "Error updating task");
                } finally {
                  props.setSubmitting(false);
                }
              })}
            >
              {isEdit && editTask ? (
                <Tabs
                  value={activeTab}
                  onValueChange={(v) => handleTabChange(v as TaskSheetTab)}
                  className="flex min-h-0 flex-1 flex-col gap-0"
                >
                  {tabBar}
                  <TabsContent
                    value="overview"
                    className={overviewTabClass}
                  >
                    {overviewLayout}
                  </TabsContent>
                  <TabsContent
                    value="time"
                    className="mt-0 min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden"
                  >
                    {timeTabLayout}
                  </TabsContent>
                  <TabsContent
                    value="activity"
                    className="mt-0 min-h-0 flex-1 overflow-y-auto px-5 py-5 data-[state=inactive]:hidden"
                  >
                    <TaskActivityTimeline
                      taskId={editTask.id}
                      refreshKey={descriptionAttachmentsRefreshKey}
                    />
                  </TabsContent>
                  <TabsContent
                    value="escalate"
                    className="mt-0 min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden"
                  >
                    <TaskEscalatePanel
                      task={editTask}
                      currentUserId={props.currentUserId}
                      onEscalated={() => props.onAfterMutate?.()}
                    />
                  </TabsContent>
                </Tabs>
              ) : (
                <div className="min-h-0 flex-1 overflow-y-auto lg:flex lg:flex-col lg:overflow-hidden">
                  {overviewLayout}
                </div>
              )}
              <SheetFooter className="mt-0 shrink-0 flex-col gap-3 border-t bg-background/80 sm:flex-row sm:items-center sm:justify-between">
                {isEdit && editTask ? (
                  !canSaveFields ? (
                    // Collaborators: no save/delete/duplicate — just close
                    <div className="flex w-full items-center justify-between gap-3">
                      <p className="text-[11px] text-muted-foreground">
                        You can update status, assign team members, add collaborators, and participate in conversation.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => props.onOpenChange(false)}
                      >
                        Close
                      </Button>
                    </div>
                  ) : (
                  <>
                    {canManageTask ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-9 w-9 shrink-0"
                          disabled={props.submitting}
                          aria-label="More actions"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="w-52">
                        <DropdownMenuItem
                          disabled={props.submitting}
                          onClick={() => setDuplicateDialogOpen(true)}
                        >
                          <Copy className="h-4 w-4" />
                          Duplicate
                        </DropdownMenuItem>
                        {showMoveToBoard ? (
                          <DropdownMenuItem
                            disabled={props.submitting}
                            onClick={() => props.onMoveToBoard?.()}
                          >
                            <FolderInput className="h-4 w-4" />
                            Move to board…
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          disabled={props.submitting}
                          onClick={() => setDeleteDialogOpen(true)}
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    ) : null}
                    <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
                      {showMoveToBoard ? (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={props.submitting}
                          onClick={() => props.onMoveToBoard?.()}
                        >
                          <FolderInput className="h-4 w-4" />
                          Move to board
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="outline"
                        disabled={props.submitting || descriptionUploading}
                        onClick={() => props.onOpenChange(false)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        loading={props.submitting}
                        loadingText="Saving…"
                        disabled={
                          descriptionUploading ||
                          (descriptionDraftFiles.length > 0 &&
                            draftsHaveInvalidNames(descriptionDraftFiles))
                        }
                      >
                        Save
                      </Button>
                    </div>
                  </>
                  )
                ) : (
                  <div className="ml-auto flex w-full gap-2 sm:w-auto">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={props.submitting}
                      onClick={() => props.onOpenChange(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      loading={props.submitting}
                      loadingText="Creating task…"
                      disabled={
                        descriptionDraftFiles.length > 0 &&
                        draftsHaveInvalidNames(descriptionDraftFiles)
                      }
                    >
                      Create task
                    </Button>
                  </div>
                )}
              </SheetFooter>
            </form>
          )}
    </>
  );

  return (
    <>
      {panel ? (
        <section className="@container flex min-h-0 w-full flex-1 flex-col gap-0 overflow-hidden bg-background" aria-label={editTask?.title ?? "Task"}>
          {sheetBody}
        </section>
      ) : (
        <Sheet open={props.open} onOpenChange={handleSheetOpenChange}>
          <SheetContent
            side="right"
            className={cn(
              "flex h-full w-full flex-col gap-0 border-l p-0",
              "duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:duration-0 motion-reduce:transition-none",
              "[transition-property:max-width,width]",
              isCreate
                ? "max-w-[100vw] sm:max-w-3xl lg:max-w-[min(48rem,calc(100vw-2rem))]"
                : fullWindow
                  ? "max-w-[100vw] sm:max-w-[100vw] lg:max-w-[100vw]"
                  : "max-w-[100vw] sm:max-w-4xl lg:max-w-[min(56rem,calc(100vw-2rem))]",
              "[&>button]:top-3.5"
            )}
          >
            {sheetBody}
          </SheetContent>
        </Sheet>
      )}

      {isEdit && editTask && !readOnly && (
        <DelegateTaskConfirmDialog
          open={delegateConfirmOpen}
          onOpenChange={(open) => {
            if (!open) {
              form.setValue("assigneeUserIds", initialEditAssigneeRef.current);
              pendingAssigneeIdsRef.current = [];
              setDelegationAddedNames([]);
            }
            setDelegateConfirmOpen(open);
          }}
          taskId={editTask.id}
          addedDisplayNames={delegationAddedNames}
            onConfirm={async (payload) => {
            const nextIds = pendingAssigneeIdsRef.current;
            const values = { ...form.getValues(), assigneeUserIds: nextIds };
            if (
              descriptionDraftFiles.length > 0 &&
              draftsHaveInvalidNames(descriptionDraftFiles)
            ) {
              toast.error("Enter a name for each file before uploading");
              return;
            }
            try {
              props.setSubmitting(true);
              let descUploads: DelegationUploadedFile[] | undefined;
              if (descriptionDraftFiles.length > 0) {
                descUploads = await uploadDescriptionFiles(editTask.id, descriptionDraftFiles);
              }
              const stillVisible = await props.executeEditTaskPatch(
                editTask,
                values,
                payload,
                descUploads
              );
              if (descUploads && descUploads.length > 0) {
                setDescriptionAttachmentsRefreshKey((k) => k + 1);
              }
              setDescriptionDraftFiles([]);
              setDelegateConfirmOpen(false);
              if (stillVisible === false) {
                props.onAfterMutate?.();
                return;
              }
              initialEditAssigneeRef.current = nextIds;
              pendingAssigneeIdsRef.current = [];
              setDelegationAddedNames([]);
              toast.success("Task saved");
              props.onAfterMutate?.();
            } catch (e: unknown) {
              form.setValue("assigneeUserIds", initialEditAssigneeRef.current);
              toast.error(e instanceof Error ? e.message : "Error updating task");
            } finally {
              props.setSubmitting(false);
            }
          }}
        />
      )}
      {isEdit && editTask && canManageTask && (
        <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
          <DialogContent showCloseButton={!props.submitting}>
            <DialogHeader>
              <DialogTitle>Delete this task?</DialogTitle>
              <DialogDescription>
                This cannot be undone. The task will be removed from the board.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                disabled={props.submitting}
                onClick={() => setDeleteDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                loading={props.submitting}
                loadingText="Deleting…"
                onClick={async () => {
                  try {
                    props.setSubmitting(true);
                    const res = await fetch(`/api/tasks/${editTask.id}`, { method: "DELETE" });
                    const data = await res.json();
                    if (!res.ok || !data.ok) throw new Error(data.error || "Failed to delete");
                    props.onTaskDeleted?.(editTask.id);
                    toast.success("Task deleted");
                    setDeleteDialogOpen(false);
                    props.onOpenChange(false);
                    props.onAfterMutate?.();
                  } catch (e: unknown) {
                    toast.error(e instanceof Error ? e.message : "Error deleting task");
                  } finally {
                    props.setSubmitting(false);
                  }
                }}
              >
                Delete task
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {isEdit && editTask && canManageTask && (
        <Dialog
          open={duplicateDialogOpen}
          onOpenChange={(next) => !dupSubmitting && setDuplicateDialogOpen(next)}
        >
          <DialogContent
            showCloseButton={!dupSubmitting}
            onInteractOutside={(e) => dupSubmitting && e.preventDefault()}
            onEscapeKeyDown={(e) => dupSubmitting && e.preventDefault()}
          >
            <DialogHeader>
              <DialogTitle>Duplicate task</DialogTitle>
              <DialogDescription>
                Copies the description, labels, assignees, customers, and estimate. The copy
                starts in To Do and opens in full window so you can edit it. Conversation,
                activity history, and worklogs are not copied.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div className="space-y-1.5">
                <Label htmlFor="dup-task-title">Title</Label>
                <Input
                  id="dup-task-title"
                  value={dupTitle}
                  onChange={(e) => setDupTitle(e.target.value)}
                  maxLength={200}
                  disabled={dupSubmitting}
                  autoComplete="off"
                />
              </div>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                disabled={dupSubmitting}
                onClick={() => setDuplicateDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                loading={dupSubmitting}
                loadingText="Duplicating…"
                disabled={!dupTitle.trim()}
                onClick={async () => {
                  if (!editTask) return;
                  const title = dupTitle.trim();
                  if (!title) {
                    toast.error("Enter a title");
                    return;
                  }
                  setDupSubmitting(true);
                  try {
                    const res = await fetch(API.TASK_CLONE(editTask.id), {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ title }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.ok) throw new Error(data.error || "Failed to duplicate");
                    toast.success("Task duplicated — opened for editing");
                    setDuplicateDialogOpen(false);
                    props.onOpenChange(false);
                    props.onAfterMutate?.();
                    props.onTaskCloned?.(data.taskId);
                  } catch (e: unknown) {
                    toast.error(e instanceof Error ? e.message : "Failed to duplicate task");
                  } finally {
                    setDupSubmitting(false);
                  }
                }}
              >
                Duplicate
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      <CustomerFormDialog
        open={customerDialogOpen}
        onOpenChange={setCustomerDialogOpen}
        customer={null}
        onCreated={(customer) => {
          props.onCustomerCreated?.(customer);
          const current = form.getValues("customerIds") ?? [];
          if (!current.includes(customer.id)) {
            form.setValue("customerIds", [...current, customer.id]);
          }
        }}
      />

      <CustomerDetailDialog
        customerId={viewCustomerId}
        open={Boolean(viewCustomerId)}
        onOpenChange={(next) => {
          if (!next) setViewCustomerId(null);
        }}
        currentTaskId={editTask?.id}
        canBrowseFiles={props.mode === "edit" && Boolean(props.canAccessFileExplorer)}
        canViewCredentials={canViewSheetCredentials}
        onOpenCredentials={canViewSheetCredentials ? setCredentialsCustomerId : undefined}
      />

      {canViewSheetCredentials && props.boardOrgId ? (
        <CustomerCredentialsDialog
          open={Boolean(credentialsCustomerId)}
          onOpenChange={(next) => {
            if (!next) setCredentialsCustomerId(null);
          }}
          orgId={props.boardOrgId}
          workspaceId={props.boardWorkspaceId}
          customers={displayCustomers}
          initialCustomerId={credentialsCustomerId}
          taskTitle={editTask?.title ?? null}
          canEdit={canEditSheetCredentials}
        />
      ) : null}

      {isEdit && props.mode === "edit" && props.canAccessFileExplorer && props.boardOrgId ? (
        <Dialog open={browseCustomerPickerOpen} onOpenChange={setBrowseCustomerPickerOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Choose a customer</DialogTitle>
              <DialogDescription>
                Open File Explorer for one of this task&apos;s customers.
              </DialogDescription>
            </DialogHeader>
            <ul className="max-h-72 space-y-1 overflow-y-auto">
              {(form.watch("customerIds") ?? (editTask?.customers ?? []).map((c) => c.id)).map(
                (cid) => {
                  const c =
                    props.customerList.find((x) => x.id === cid) ||
                    editTask?.customers?.find((x) => x.id === cid);
                  if (!c) return null;
                  return (
                    <li key={cid}>
                      <button
                        type="button"
                        className="flex w-full flex-col rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
                        disabled={browseFilesBusy}
                        onClick={async () => {
                          setBrowseFilesBusy(true);
                          try {
                            const orgId = props.boardOrgId!;
                            const taskId = editTask!.id;
                            const sp = new URLSearchParams({ taskId, customerId: cid });
                            const res = await fetch(
                              `${API.ORG_FILES_TASK_BROWSE_TARGET(orgId)}?${sp}`,
                              { credentials: "include" }
                            );
                            const json = await res.json();
                            if (!res.ok || !json.ok) {
                              toast.error(json.error || "Could not open File Explorer");
                              return;
                            }
                            const qs = new URLSearchParams({ taskId });
                            if (props.boardWorkspaceId) qs.set("workspaceId", props.boardWorkspaceId);
                            setBrowseCustomerPickerOpen(false);
                            router.push(
                              `/files/customers/${json.customerId}/fy/${json.fyKey}?${qs}`
                            );
                          } catch {
                            toast.error("Could not open File Explorer");
                          } finally {
                            setBrowseFilesBusy(false);
                          }
                        }}
                      >
                        <span className="font-medium">{c.customerName}</span>
                        {"companyName" in c && typeof (c as { companyName?: string }).companyName === "string" && (c as { companyName?: string }).companyName ? (
                          <span className="text-xs text-muted-foreground">
                            {(c as { companyName: string }).companyName}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                }
              )}
            </ul>
          </DialogContent>
        </Dialog>
      ) : null}

      {props.boardOrgId ? (
        <InviteCollaboratorDialog
          open={inviteCollaboratorOpen}
          onOpenChange={setInviteCollaboratorOpen}
          orgId={props.boardOrgId}
          taskId={isEdit && editTask ? editTask.id : undefined}
          onCollaboratorInvited={(collaborator) => {
            if (!collaborator.userId) return;
            const cleanEmail = collaborator.email?.toLowerCase().trim();
            setInvitedCollaborators((prev) => [
              ...prev.filter(
                (p) =>
                  p.userId !== collaborator.userId &&
                  (!cleanEmail || !p.email || p.email.toLowerCase().trim() !== cleanEmail)
              ),
              collaborator,
            ]);
            const nextCollabs = [collaborator.userId];
            form.setValue("collaboratorUserIds", nextCollabs, {
              shouldDirty: true,
              shouldValidate: true,
            });
            handleCollaboratorChange(nextCollabs);
          }}
        />
      ) : null}
    </>
  );
}
