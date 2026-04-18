"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ChevronDown, Copy, Paperclip, Repeat, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { API } from "@/lib/api-paths";
import { DelegateTaskConfirmDialog } from "@/components/board/DelegateTaskConfirmDialog";
import type { DelegationUploadedFile } from "@/components/board/DelegateTaskConfirmDialog";
import { DescriptionAttachmentsCumulative } from "@/components/board/DescriptionAttachmentsCumulative";
import { TaskActivityTimeline } from "@/components/board/TaskActivityTimeline";
import { TaskWorklogPanel } from "@/components/board/TaskWorklogPanel";
import type { Member, TaskDTO, TaskTimeSummary } from "@/components/board/board-types";
import { TaskFormSchema, type TaskFormValues } from "@/lib/task-form-schema";
import { cn } from "@/lib/utils";
import {
  formatDurationShort,
  minutesToDurationInput,
  parseDurationInputToMinutes,
} from "@/lib/worklog/utils";

type ColumnLite = { id: string; name: string };

type CustomerLite = { id: string; customerName: string; email: string };

function MetaSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border bg-muted/10 p-4">
      <div className="mb-4">
        <h3 className="text-sm font-semibold">{title}</h3>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function emptyCreateValues(columnId: string): TaskFormValues {
  return {
    title: "",
    description: "",
    columnId,
    priority: "medium",
    assigneeUserId: null,
    customerId: null,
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
}: {
  form: UseFormReturn<TaskFormValues>;
  id: string;
  readOnly?: boolean;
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

  const { ref: rhfRef, ...descField } = form.register("description");

  return (
    <Textarea
      id={id}
      {...descField}
      placeholder="Optional details"
      rows={2}
      readOnly={readOnly}
      ref={(el) => {
        ref.current = el;
        rhfRef(el);
      }}
      className="min-h-[3rem] resize-none overflow-hidden"
      onInput={resize}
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

async function uploadDescriptionFiles(
  taskId: string,
  files: File[]
): Promise<DelegationUploadedFile[]> {
  const out: DelegationUploadedFile[] = [];
  for (const f of files) {
    const fd = new FormData();
    fd.append("file", f);
    const res = await fetch(API.TASK_DESCRIPTION_UPLOAD(taskId), {
      method: "POST",
      body: fd,
      credentials: "include",
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      file?: {
        storagePath: string;
        fileName: string;
        sizeBytes: number;
        contentType?: string | null;
      };
    };
    if (!res.ok || !data.ok || !data.file) {
      throw new Error(data.error || "Upload failed");
    }
    out.push({
      storagePath: data.file.storagePath,
      fileName: data.file.fileName,
      sizeBytes: data.file.sizeBytes,
      contentType: data.file.contentType ?? null,
    });
  }
  return out;
}

export type TaskFormSheetProps =
  | {
      mode: "create";
      open: boolean;
      onOpenChange: (open: boolean) => void;
      boardId: string;
      boardOrgId: string;
      boardWorkspaceId: string;
      columns: ColumnLite[];
      members: Member[];
      customerList: CustomerLite[];
      submitting: boolean;
      setSubmitting: (v: boolean) => void;
      initialColumnId?: string | null;
      onTaskCreated: (task: TaskDTO) => void;
      onAfterMutate?: () => void;
    }
  | {
      mode: "edit";
      open: boolean;
      onOpenChange: (open: boolean) => void;
      task: TaskDTO;
      readOnly: boolean;
      boardId: string;
      columns: ColumnLite[];
      members: Member[];
      customerList: CustomerLite[];
      submitting: boolean;
      setSubmitting: (v: boolean) => void;
      executeEditTaskPatch: (
        task: TaskDTO,
        values: TaskFormValues,
        delegation?: { reason: string; attachments: DelegationUploadedFile[] },
        descriptionAttachments?: DelegationUploadedFile[]
      ) => Promise<void>;
      onUnassignAssignee: (task: TaskDTO) => Promise<void>;
      onTaskDeleted?: (taskId: string) => void;
      /** Called after a successful duplicate (new task id). */
      onTaskCloned?: (newTaskId: string) => void;
      onAfterMutate?: () => void;
      onTaskTimeSummaryChange?: (taskId: string, summary: TaskTimeSummary) => void;
    };

export function TaskFormSheet(props: TaskFormSheetProps) {
  const form = useForm<TaskFormValues>({
    resolver: zodResolver(TaskFormSchema),
    defaultValues: emptyCreateValues(""),
  });

  const titleId = useId();
  const descId = useId();
  const columnFieldId = useId();
  const priorityId = useId();
  const dueId = useId();
  const customerFieldId = useId();
  const assigneeId = useId();
  const originalEstimateId = useId();
  const remainingEstimateId = useId();
  const repeatCheckboxId = useId();

  const titleInputRef = useRef<HTMLInputElement>(null);
  const initialEditAssigneeRef = useRef<string | null>(null);
  const [delegateConfirmOpen, setDelegateConfirmOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [dupTitle, setDupTitle] = useState("");
  const [dupColumnId, setDupColumnId] = useState("");
  const [dupSubmitting, setDupSubmitting] = useState(false);
  const [delegationTargetUserId, setDelegationTargetUserId] = useState<string | null>(null);
  const [delegationTargetDisplayName, setDelegationTargetDisplayName] = useState<string | null>(
    null
  );
  const [descriptionDraftFiles, setDescriptionDraftFiles] = useState<File[]>([]);
  const descriptionFileInputRef = useRef<HTMLInputElement>(null);

  const isCreate = props.mode === "create";
  const isEdit = props.mode === "edit";
  const editTask = isEdit ? props.task : null;
  const readOnly = isEdit && props.readOnly;

  useEffect(() => {
    if (!props.open) return;
    if (isCreate) {
      const col = props.initialColumnId ?? props.columns[0]?.id ?? "";
      form.reset(emptyCreateValues(col));
      setDescriptionDraftFiles([]);
    }
  }, [props.open, isCreate, isCreate ? props.initialColumnId : undefined, props.columns, form]);

  useEffect(() => {
    if (!props.open || !isEdit || !editTask) return;
    form.reset({
      title: editTask.title,
      description: editTask.description ?? "",
      columnId: editTask.columnId,
      priority: editTask.priority ?? "medium",
      assigneeUserId: editTask.assigneeUserId ?? null,
      customerId: editTask.customerId ?? null,
      dueDate: editTask.dueDate ? editTask.dueDate.slice(0, 10) : "",
      originalEstimate: minutesToDurationInput(editTask.originalEstimateMinutes),
      remainingEstimate: minutesToDurationInput(editTask.remainingEstimateMinutes),
      repeatEnabled: false,
      recurrenceType: "daily",
      recurrenceConfig: { interval: 1 },
    });
    initialEditAssigneeRef.current = editTask.assigneeUserId ?? null;
    setDelegateConfirmOpen(false);
    setDelegationTargetUserId(null);
    setDelegationTargetDisplayName(null);
    setDescriptionDraftFiles([]);
  }, [props.open, isEdit, editTask?.id, form]);

  useEffect(() => {
    if (!duplicateDialogOpen || !editTask) return;
    setDupTitle(`${editTask.title} (Copy)`);
    setDupColumnId(editTask.columnId);
  }, [duplicateDialogOpen, editTask?.id, editTask?.title, editTask?.columnId]);

  useEffect(() => {
    if (!props.open || readOnly) return;
    const t = requestAnimationFrame(() => titleInputRef.current?.focus());
    return () => cancelAnimationFrame(t);
  }, [props.open, readOnly]);

  const handleSheetOpenChange = (next: boolean) => {
    if (!next) {
      setDeleteDialogOpen(false);
      setDuplicateDialogOpen(false);
      if (isCreate) {
        form.reset(emptyCreateValues(props.columns[0]?.id ?? ""));
        setDescriptionDraftFiles([]);
      }
    }
    props.onOpenChange(next);
  };

  const handleEditAssigneeChange = (v: string) => {
    if (!isEdit || !editTask || readOnly) return;
    const next = v === "none" ? null : v;
    if (next === null) {
      if (initialEditAssigneeRef.current) {
        void (async () => {
          try {
            await props.onUnassignAssignee(editTask);
            form.setValue("assigneeUserId", null);
            initialEditAssigneeRef.current = null;
          } catch {
            /* parent shows toast */
          }
        })();
      } else {
        form.setValue("assigneeUserId", null);
      }
      return;
    }
    if (next === initialEditAssigneeRef.current) {
      form.setValue("assigneeUserId", next);
      return;
    }
    const m = props.members.find((x) => x.userId === next);
    setDelegationTargetUserId(next);
    setDelegationTargetDisplayName(m?.displayName ?? "Unknown");
    form.setValue("assigneeUserId", next);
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

  const issueOverview = (
    <section className="rounded-lg border bg-background p-5">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-medium uppercase tracking-[0.18em]">
            {isEdit && editTask ? `Task ${editTask.id.slice(0, 8).toUpperCase()}` : "New issue"}
          </span>
          <Badge variant="outline">{currentColumnName}</Badge>
          <Badge variant="secondary" className="capitalize">
            {currentPriority}
          </Badge>
        </div>

        <div className="space-y-2">
          {readOnly ? (
            <h2 className="text-2xl font-semibold tracking-tight">{editTask?.title}</h2>
          ) : (
            <Input
              id={titleId}
              {...titleField}
              ref={(el) => {
                titleInputRef.current = el;
                titleRef(el);
              }}
              placeholder="Task title"
              className="h-auto border-0 px-0 text-2xl font-semibold shadow-none focus-visible:ring-0"
            />
          )}
          {!readOnly && form.formState.errors.title && (
            <p className="text-xs text-red-500">{form.formState.errors.title.message}</p>
          )}
          <p className="text-sm text-muted-foreground">
            Keep the task summary on the left and issue metadata on the right, similar to classic Jira.
          </p>
        </div>
      </div>
    </section>
  );

  const descriptionSection = (
    <section className="rounded-lg border bg-background p-5">
      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Description</h3>
        </div>
        {readOnly ? (
          <>
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">
              {(editTask?.description ?? "").trim() || "Add a description for this issue."}
            </p>
            {editTask ? <DescriptionAttachmentsCumulative taskId={editTask.id} /> : null}
          </>
        ) : (
          <>
            <AutoDescriptionField form={form} id={descId} />
            <div className="mt-2 space-y-2">
              <input
                ref={descriptionFileInputRef}
                type="file"
                className="sr-only"
                multiple
                onChange={(e) => {
                  const list = e.target.files;
                  if (!list?.length) return;
                  setDescriptionDraftFiles((prev) => [...prev, ...Array.from(list)]);
                  e.target.value = "";
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1.5"
                  onClick={() => descriptionFileInputRef.current?.click()}
                >
                  <Paperclip className="h-3.5 w-3.5" />
                  Attach files
                </Button>
                {descriptionDraftFiles.length > 0 ? (
                  <span className="text-xs text-muted-foreground">
                    {descriptionDraftFiles.length} file(s) — uploaded when you save
                  </span>
                ) : null}
              </div>
              {descriptionDraftFiles.length > 0 ? (
                <ul className="flex flex-col gap-1.5">
                  {descriptionDraftFiles.map((f, i) => (
                    <li
                      key={`${f.name}-${i}-${f.size}`}
                      className="flex max-w-full items-center justify-between gap-2 rounded-md border bg-muted/30 px-2 py-1.5 text-xs"
                    >
                      <span className="min-w-0 truncate">{f.name}</span>
                      <button
                        type="button"
                        className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        onClick={() =>
                          setDescriptionDraftFiles((prev) => prev.filter((_, j) => j !== i))
                        }
                        aria-label={`Remove ${f.name}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </>
        )}
      </div>
    </section>
  );

  const detailsRail = (
    <div className="space-y-4">
      <MetaSection title="Details">
        <div className="space-y-1.5">
          <Label htmlFor={columnFieldId}>Status</Label>
          {readOnly ? (
            <p className="text-sm">{currentColumnName}</p>
          ) : (
            <Select value={form.watch("columnId")} onValueChange={(v) => form.setValue("columnId", v)}>
              <SelectTrigger id={columnFieldId}>
                <SelectValue placeholder="Select column" />
              </SelectTrigger>
              <SelectContent>
                {props.columns.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {!readOnly && form.formState.errors.columnId && (
            <p className="text-xs text-red-500">{form.formState.errors.columnId.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={priorityId}>Priority</Label>
          {readOnly ? (
            <p className="text-sm capitalize">{editTask?.priority ?? "medium"}</p>
          ) : (
            <Select
              value={form.watch("priority") ?? "medium"}
              onValueChange={(v) => form.setValue("priority", v as TaskFormValues["priority"])}
            >
              <SelectTrigger id={priorityId}>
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
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={assigneeId}>Assignee</Label>
          {readOnly ? (
            <p className="text-sm">{editTask?.assigneeDisplayName ?? "Unassigned"}</p>
          ) : isEdit ? (
            <>
              <p className="text-xs text-muted-foreground">
                Reassigning opens delegation. Unassigning saves immediately.
              </p>
              <Select value={form.watch("assigneeUserId") ?? "none"} onValueChange={handleEditAssigneeChange}>
                <SelectTrigger id={assigneeId}>
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unassigned</SelectItem>
                  {props.members.map((m) => (
                    <SelectItem key={m.userId} value={m.userId}>
                      {m.displayName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          ) : (
            <Select
              value={form.watch("assigneeUserId") ?? "none"}
              onValueChange={(v) => form.setValue("assigneeUserId", v === "none" ? null : v)}
            >
              <SelectTrigger id={assigneeId}>
                <SelectValue placeholder="Unassigned" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {props.members.map((m) => (
                  <SelectItem key={m.userId} value={m.userId}>
                    {m.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={dueId}>Due date</Label>
          {readOnly ? (
            <p className="text-sm">
              {editTask?.dueDate ? new Date(editTask.dueDate).toLocaleDateString() : "—"}
            </p>
          ) : (
            <Input id={dueId} type="date" {...form.register("dueDate")} className="w-full" />
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={customerFieldId}>Customer</Label>
          {readOnly ? (
            <p className="text-sm">
              {props.customerList.find((c) => c.id === editTask?.customerId)?.customerName ?? "—"}
            </p>
          ) : (
            <Select
              value={form.watch("customerId") ?? "none"}
              onValueChange={(v) => form.setValue("customerId", v === "none" ? null : v)}
            >
              <SelectTrigger id={customerFieldId}>
                <SelectValue placeholder="No customer" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No customer</SelectItem>
                {props.customerList.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.customerName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {!readOnly && props.customerList.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No customers yet.{" "}
              <Link href="/settings/customers" className="underline">
                Add in Settings
              </Link>
            </p>
          )}
        </div>
      </MetaSection>

      <MetaSection title="Estimates">
        <div className="space-y-1.5">
          <Label htmlFor={originalEstimateId}>Original estimate</Label>
          {readOnly ? (
            <p className="text-sm">
              {editTask?.originalEstimateMinutes
                ? formatDurationShort(editTask.originalEstimateMinutes)
                : "—"}
            </p>
          ) : (
            <>
              <Input
                id={originalEstimateId}
                placeholder="e.g. 8h"
                {...form.register("originalEstimate")}
              />
              <p className="text-xs text-muted-foreground">Examples: 2h, 45m, 1h 30m</p>
            </>
          )}
          {!readOnly && form.formState.errors.originalEstimate && (
            <p className="text-xs text-red-500">{form.formState.errors.originalEstimate.message}</p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={remainingEstimateId}>Remaining estimate</Label>
          {readOnly ? (
            <p className="text-sm">
              {editTask?.remainingEstimateMinutes
                ? formatDurationShort(editTask.remainingEstimateMinutes)
                : "—"}
            </p>
          ) : (
            <>
              <Input
                id={remainingEstimateId}
                placeholder="e.g. 4h"
                {...form.register("remainingEstimate")}
              />
              <p className="text-xs text-muted-foreground">Leave blank to keep it unset.</p>
            </>
          )}
          {!readOnly && form.formState.errors.remainingEstimate && (
            <p className="text-xs text-red-500">{form.formState.errors.remainingEstimate.message}</p>
          )}
        </div>
      </MetaSection>

      {isEdit && editTask ? (
        <TaskWorklogPanel
          task={editTask}
          readOnly={readOnly}
          onSummaryChange={(summary) => props.onTaskTimeSummaryChange?.(editTask.id, summary)}
        />
      ) : null}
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
        <div className="rounded-lg border bg-muted/30 p-3">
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
      <div className="flex items-start gap-2 rounded-lg border p-3 text-sm text-muted-foreground">
        <Repeat className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {editTask.recurrenceTemplateId
            ? "This task is an instance of a recurring task."
            : `Repeats ${editTask.recurrenceType}. Recurrence cannot be edited.`}
        </span>
      </div>
    ) : null;

  const detailsLayout = (
    <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row">
      <div className="space-y-4 px-4 py-4 lg:flex-1 lg:min-w-0 lg:overflow-y-auto">
        {issueOverview}
        {descriptionSection}
        {recurrenceCreateBlock}
        {editRecurrenceNotice}
      </div>
      <aside className="space-y-4 border-t px-4 py-4 lg:w-[320px] lg:shrink-0 lg:border-l lg:border-t-0 lg:overflow-y-auto">
        {detailsRail}
      </aside>
    </div>
  );

  const sheetTitle = isCreate ? "Create task" : "Task details";

  return (
    <>
      <Sheet open={props.open} onOpenChange={handleSheetOpenChange}>
        <SheetContent
          side="right"
          className={cn(
            "flex h-full w-full flex-col gap-0 border-l p-0 lg:max-w-6xl",
            "[&>button]:top-3.5"
          )}
        >
          <SheetHeader className="shrink-0 space-y-1 border-b px-4 py-4 text-left">
            <SheetTitle className="pr-8">{sheetTitle}</SheetTitle>
            <p className="pr-8 text-sm text-muted-foreground">
              Open the issue, keep metadata visible, and log time without leaving the task view.
            </p>
          </SheetHeader>

          {readOnly && editTask ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <Tabs defaultValue="details" className="flex min-h-0 flex-1 flex-col gap-0">
                <div className="shrink-0 border-b px-4 pt-3">
                  <TabsList className="w-full justify-start sm:w-auto">
                    <TabsTrigger value="details">Details</TabsTrigger>
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                  </TabsList>
                </div>
                <TabsContent
                  value="details"
                  className="min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden lg:flex lg:flex-col lg:overflow-hidden"
                >
                  {detailsLayout}
                </TabsContent>
                <TabsContent
                  value="activity"
                  className="min-h-0 flex-1 overflow-y-auto px-4 py-4 data-[state=inactive]:hidden"
                >
                  <TaskActivityTimeline taskId={editTask.id} />
                </TabsContent>
              </Tabs>
              <SheetFooter className="shrink-0 border-t">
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
                        orgId: props.boardOrgId,
                        workspaceId: props.boardWorkspaceId,
                        columnId: values.columnId,
                        title: values.title,
                        description: values.description || null,
                        priority: values.priority ?? "medium",
                        assigneeUserId: values.assigneeUserId || null,
                        customerId: values.customerId || null,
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
                      assigneeUserId?: string | null;
                      customerId?: string | null;
                      dueDate?: string | null;
                      originalEstimateMinutes?: number | null;
                      remainingEstimateMinutes?: number | null;
                      recurrenceType?: string | null;
                      recurrenceConfig?: Record<string, unknown> | null;
                      recurrenceTemplateId?: string | null;
                    };
                    const assignee = raw.assigneeUserId
                      ? props.members.find((m) => m.userId === raw.assigneeUserId)
                      : null;
                    const task: TaskDTO = {
                      ...raw,
                      priority: (raw.priority as TaskDTO["priority"]) ?? "medium",
                      customerId: raw.customerId ?? null,
                      assigneeDisplayName: assignee?.displayName ?? null,
                      assigneeAvatarUrl: assignee?.avatarUrl ?? null,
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
                    form.reset(emptyCreateValues(props.columns[0]?.id ?? ""));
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
                  await props.executeEditTaskPatch(
                    editTask,
                    {
                      ...values,
                      originalEstimate: values.originalEstimate ?? "",
                      remainingEstimate: values.remainingEstimate ?? "",
                    },
                    undefined,
                    descUploads
                  );
                  setDescriptionDraftFiles([]);
                  toast.success("Task updated");
                  props.onOpenChange(false);
                  props.onAfterMutate?.();
                } catch (e: unknown) {
                  toast.error(e instanceof Error ? e.message : "Error updating task");
                } finally {
                  props.setSubmitting(false);
                }
              })}
            >
              {isEdit && editTask ? (
                <Tabs defaultValue="details" className="flex min-h-0 flex-1 flex-col gap-0">
                  <div className="shrink-0 border-b px-4 pt-3">
                    <TabsList className="w-full justify-start sm:w-auto">
                      <TabsTrigger value="details">Details</TabsTrigger>
                      <TabsTrigger value="activity">Activity</TabsTrigger>
                    </TabsList>
                  </div>
                  <TabsContent
                    value="details"
                    className="min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden lg:flex lg:flex-col lg:overflow-hidden"
                  >
                    {detailsLayout}
                  </TabsContent>
                  <TabsContent
                    value="activity"
                    className="min-h-0 flex-1 overflow-y-auto px-4 py-4 data-[state=inactive]:hidden"
                  >
                    <TaskActivityTimeline taskId={editTask.id} />
                  </TabsContent>
                </Tabs>
              ) : (
                <div className="min-h-0 flex-1 overflow-y-auto lg:flex lg:flex-col lg:overflow-hidden">
                  {detailsLayout}
                </div>
              )}
              <SheetFooter className="mt-0 shrink-0 flex-col gap-3 border-t sm:flex-row sm:items-center sm:justify-between">
                {isEdit && editTask ? (
                  <>
                    <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                      <Button
                        type="button"
                        variant="outline"
                        className="border-destructive/40 text-destructive hover:bg-destructive/10"
                        disabled={props.submitting}
                        onClick={() => setDeleteDialogOpen(true)}
                      >
                        Delete
                      </Button>
                      <TooltipProvider delayDuration={300}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="outline"
                              className="inline-flex items-center gap-2"
                              disabled={props.submitting}
                              onClick={() => setDuplicateDialogOpen(true)}
                            >
                              <Copy className="h-4 w-4" />
                              Duplicate
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-xs">
                            <p className="text-xs">
                              Choose title and column for the copy. Comments and labels are included;
                              delegation and description history are not.
                            </p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </div>
                    <div className="flex w-full gap-2 sm:w-auto sm:justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={props.submitting}
                        onClick={() => props.onOpenChange(false)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" loading={props.submitting} loadingText="Saving…">
                        Save
                      </Button>
                    </div>
                  </>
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
                    <Button type="submit" loading={props.submitting} loadingText="Creating task…">
                      Create task
                    </Button>
                  </div>
                )}
              </SheetFooter>
            </form>
          )}
        </SheetContent>
      </Sheet>

      {isEdit && editTask && !readOnly && (
        <DelegateTaskConfirmDialog
          open={delegateConfirmOpen}
          onOpenChange={(open) => {
            if (!open) {
              form.setValue("assigneeUserId", initialEditAssigneeRef.current);
              setDelegationTargetUserId(null);
              setDelegationTargetDisplayName(null);
            }
            setDelegateConfirmOpen(open);
          }}
          taskId={editTask.id}
          delegateToDisplayName={delegationTargetDisplayName}
          onConfirm={async (payload) => {
            if (!delegationTargetUserId) return;
            const targetUserId = delegationTargetUserId;
            const values = form.getValues();
            try {
              props.setSubmitting(true);
              let descUploads: DelegationUploadedFile[] | undefined;
              if (descriptionDraftFiles.length > 0) {
                descUploads = await uploadDescriptionFiles(editTask.id, descriptionDraftFiles);
              }
              await props.executeEditTaskPatch(editTask, values, payload, descUploads);
              setDescriptionDraftFiles([]);
              initialEditAssigneeRef.current = targetUserId;
              setDelegationTargetUserId(null);
              setDelegationTargetDisplayName(null);
              toast.success("Task updated");
              setDelegateConfirmOpen(false);
              props.onOpenChange(false);
              props.onAfterMutate?.();
            } catch (e: unknown) {
              toast.error(e instanceof Error ? e.message : "Error updating task");
            } finally {
              props.setSubmitting(false);
            }
          }}
        />
      )}
      {isEdit && editTask && !readOnly && (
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

      {isEdit && editTask && !readOnly && (
        <Dialog open={duplicateDialogOpen} onOpenChange={setDuplicateDialogOpen}>
          <DialogContent showCloseButton={!dupSubmitting}>
            <DialogHeader>
              <DialogTitle>Duplicate task</DialogTitle>
              <DialogDescription>
                Comments and label links are copied. Delegation history and description attachment history
                are not.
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
              <div className="space-y-1.5">
                <Label htmlFor="dup-task-column">Column</Label>
                <Select
                  value={dupColumnId}
                  onValueChange={setDupColumnId}
                  disabled={dupSubmitting}
                >
                  <SelectTrigger id="dup-task-column">
                    <SelectValue placeholder="Column" />
                  </SelectTrigger>
                  <SelectContent>
                    {props.columns.map((col) => (
                      <SelectItem key={col.id} value={col.id}>
                        {col.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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
                disabled={!dupTitle.trim() || !dupColumnId}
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
                      body: JSON.stringify({ title, columnId: dupColumnId }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.ok) throw new Error(data.error || "Failed to duplicate");
                    toast.success("Task duplicated");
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

    </>
  );
}
