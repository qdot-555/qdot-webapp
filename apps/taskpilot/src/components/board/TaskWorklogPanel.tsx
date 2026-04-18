"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction,
} from "react";
import { Clock3, History, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import {
  formatDurationShort,
  minutesToDurationInput,
  parseDurationInputToMinutes,
} from "@/lib/worklog/utils";
import type { TaskDTO, TaskTimeSummary, TaskWorklogEntry } from "./board-types";

type WorklogResponse = {
  ok: true;
  summary: TaskTimeSummary | null;
  worklogs: TaskWorklogEntry[];
};

type WorklogMutationBody = {
  startedAt: string;
  minutesSpent: number;
  description: string | null;
};

function buildFallbackSummary(task: TaskDTO): TaskTimeSummary {
  return {
    originalEstimateMinutes: task.originalEstimateMinutes ?? null,
    remainingEstimateMinutes: task.remainingEstimateMinutes ?? null,
    loggedMinutes: task.loggedMinutes ?? 0,
    worklogCount: task.worklogCount ?? 0,
  };
}

function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return offsetDate.toISOString().slice(0, 16);
}

function nowDateTimeLocalValue(): string {
  return toDateTimeLocalValue(new Date().toISOString());
}

function formatClockTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(date);
}

type EditorState = {
  timeSpent: string;
  startedAt: string;
  description: string;
  error: string | null;
  saving: boolean;
  editingWorklogId: string | null;
};

function freshEditorState(): EditorState {
  return {
    timeSpent: "",
    startedAt: nowDateTimeLocalValue(),
    description: "",
    error: null,
    saving: false,
    editingWorklogId: null,
  };
}

type WorklogDayGroup = {
  key: string;
  date: Date;
  entries: TaskWorklogEntry[];
  totalMinutes: number;
};

function groupWorklogsByDay(
  worklogs: ReadonlyArray<TaskWorklogEntry>
): WorklogDayGroup[] {
  const groups = new Map<string, WorklogDayGroup>();
  for (const worklog of worklogs) {
    const started = new Date(worklog.startedAt);
    if (Number.isNaN(started.getTime())) continue;
    const year = started.getFullYear();
    const month = started.getMonth();
    const day = started.getDate();
    const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const existing = groups.get(key);
    if (existing) {
      existing.entries.push(worklog);
      existing.totalMinutes += worklog.minutesSpent;
    } else {
      groups.set(key, {
        key,
        date: new Date(year, month, day),
        entries: [worklog],
        totalMinutes: worklog.minutesSpent,
      });
    }
  }
  return Array.from(groups.values())
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .map((group) => ({
      ...group,
      entries: group.entries.sort(
        (a, b) =>
          new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
      ),
    }));
}

function formatDayGroupLabel(date: Date): string {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (date.getTime() === today.getTime()) return "Today";
  if (date.getTime() === yesterday.getTime()) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

function TimeProgressHero({ summary }: { readonly summary: TaskTimeSummary }) {
  const estimate = summary.originalEstimateMinutes ?? 0;
  const logged = summary.loggedMinutes ?? 0;
  const remaining = summary.remainingEstimateMinutes ?? 0;
  const hasEstimate = estimate > 0;
  const ratio = hasEstimate ? logged / estimate : 0;
  const isOver = hasEstimate && logged > estimate;
  const isNear = hasEstimate && !isOver && ratio >= 0.9;

  const loggedPercent = hasEstimate ? Math.min(ratio, 1) * 100 : 0;
  const remainingPercent = hasEstimate ? Math.max(100 - loggedPercent, 0) : 0;
  const overByMinutes = isOver ? logged - estimate : 0;
  const percentLabel = hasEstimate ? `${Math.round(ratio * 100)}%` : null;

  const loggedBarColor = isOver
    ? "bg-red-500"
    : isNear
      ? "bg-amber-500"
      : "bg-emerald-500";

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <HeroStat
          label="Spent"
          value={logged > 0 ? formatDurationShort(logged) : "0m"}
          tone={isOver ? "danger" : logged > 0 ? "accent" : "default"}
        />
        <HeroStat
          label="Estimate"
          value={hasEstimate ? formatDurationShort(estimate) : "—"}
          tone="default"
        />
        <HeroStat
          label="Remaining"
          value={
            summary.remainingEstimateMinutes != null
              ? remaining > 0
                ? formatDurationShort(remaining)
                : "0m"
              : "—"
          }
          tone={
            summary.remainingEstimateMinutes != null && remaining === 0 && hasEstimate
              ? "muted"
              : "default"
          }
        />
      </div>

      {hasEstimate ? (
        <div
          className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={Math.round(ratio * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Time logged versus estimate"
        >
          <div
            className={`${loggedBarColor} transition-[width] duration-300`}
            style={{ width: `${loggedPercent}%` }}
          />
          {!isOver ? (
            <div
              className="bg-muted-foreground/15"
              style={{ width: `${remainingPercent}%` }}
            />
          ) : null}
        </div>
      ) : (
        <div className="flex h-2.5 w-full items-center justify-center rounded-full border border-dashed border-muted-foreground/40 text-[10px] text-muted-foreground">
          Set an estimate to see progress
        </div>
      )}

      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">
          {hasEstimate ? (
            <>
              <span className="font-medium text-foreground">{percentLabel}</span>{" "}
              of estimate used
            </>
          ) : logged > 0 ? (
            <>Logged without an estimate</>
          ) : (
            <>No time logged yet</>
          )}
        </span>
        {isOver ? (
          <span className="font-medium text-red-600 dark:text-red-400">
            {formatDurationShort(overByMinutes)} over
          </span>
        ) : null}
      </div>
    </div>
  );
}

function HeroStat({
  label,
  value,
  tone,
}: {
  readonly label: string;
  readonly value: string;
  readonly tone: "default" | "accent" | "danger" | "muted";
}) {
  const valueClass =
    tone === "danger"
      ? "text-red-600 dark:text-red-400"
      : tone === "accent"
        ? "text-foreground"
        : tone === "muted"
          ? "text-muted-foreground"
          : "text-foreground";
  return (
    <div className="rounded-md border bg-background px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className={`mt-0.5 text-base font-semibold tabular-nums ${valueClass}`}>
        {value}
      </div>
    </div>
  );
}

function InlineWorklogForm({
  editor,
  setEditor,
  onSubmit,
  onCancelEdit,
}: {
  readonly editor: EditorState;
  readonly setEditor: Dispatch<SetStateAction<EditorState>>;
  readonly onSubmit: () => void;
  readonly onCancelEdit: () => void;
}) {
  const timeInputId = "worklog-time-spent";
  const startedAtId = "worklog-started-at";
  const descriptionId = "worklog-description";
  const [descriptionFocused, setDescriptionFocused] = useState(false);
  const isEditing = editor.editingWorklogId != null;

  const submitOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !editor.saving) {
      event.preventDefault();
      onSubmit();
    }
  };

  const submitOnEnterTextarea = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === "Enter" &&
      (event.ctrlKey || event.metaKey) &&
      !editor.saving
    ) {
      event.preventDefault();
      onSubmit();
    }
  };

  const resetStartedAtToNow = () => {
    setEditor((current) => ({
      ...current,
      startedAt: nowDateTimeLocalValue(),
      error: null,
    }));
  };

  const descriptionExpanded = descriptionFocused || editor.description.length > 0;

  return (
    <div className="@container/worklog-form space-y-2 rounded-lg border bg-background p-3">
      <div className="grid grid-cols-1 gap-2 @md/worklog-form:grid-cols-2 @md/worklog-form:gap-3">
        <div className="min-w-0 space-y-1">
          <Label htmlFor={timeInputId} className="text-xs text-muted-foreground">
            Time spent
          </Label>
          <Input
            id={timeInputId}
            placeholder="1h 30m, 45m, 2h…"
            value={editor.timeSpent}
            disabled={editor.saving}
            onChange={(event) =>
              setEditor((current) => ({
                ...current,
                timeSpent: event.target.value,
                error: null,
              }))
            }
            onKeyDown={submitOnEnter}
            aria-invalid={editor.error ? true : undefined}
            aria-describedby={editor.error ? "worklog-error" : undefined}
            className="w-full"
          />
        </div>
        <div className="min-w-0 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={startedAtId} className="text-xs text-muted-foreground">
              Started
            </Label>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50"
              onClick={resetStartedAtToNow}
              disabled={editor.saving}
              title="Set to current time"
            >
              <RotateCcw className="h-3 w-3" aria-hidden />
              Now
            </button>
          </div>
          <Input
            id={startedAtId}
            type="datetime-local"
            value={editor.startedAt}
            disabled={editor.saving}
            onChange={(event) =>
              setEditor((current) => ({
                ...current,
                startedAt: event.target.value,
                error: null,
              }))
            }
            className="w-full min-w-0"
          />
        </div>
      </div>

      <Textarea
        id={descriptionId}
        rows={descriptionExpanded ? 3 : 1}
        placeholder="What did you do? (optional)"
        value={editor.description}
        disabled={editor.saving}
        onFocus={() => setDescriptionFocused(true)}
        onBlur={() => setDescriptionFocused(false)}
        onChange={(event) =>
          setEditor((current) => ({
            ...current,
            description: event.target.value,
            error: null,
          }))
        }
        onKeyDown={submitOnEnterTextarea}
        className="min-h-0 w-full resize-none text-sm transition-[min-height]"
      />

      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="mr-auto min-w-0 flex-1 basis-full @sm/worklog-form:basis-auto">
          {editor.error ? (
            <p id="worklog-error" className="truncate text-xs text-destructive">
              {editor.error}
            </p>
          ) : (
            <p className="truncate text-[11px] text-muted-foreground">
              {isEditing
                ? "Editing existing entry."
                : descriptionExpanded
                  ? "Press Ctrl+Enter to log."
                  : "Press Enter in the time field to log."}
            </p>
          )}
        </div>
        {isEditing ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs"
            disabled={editor.saving}
            onClick={onCancelEdit}
          >
            Cancel edit
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          loading={editor.saving}
          loadingText="Saving…"
          onClick={onSubmit}
        >
          {isEditing ? "Save changes" : "Log work"}
        </Button>
      </div>
    </div>
  );
}

function WorklogHistoryEntry({
  worklog,
  readOnly,
  maxMinutesInDay,
  isBeingEdited,
  onEdit,
  onRequestDelete,
}: {
  readonly worklog: TaskWorklogEntry;
  readonly readOnly: boolean;
  readonly maxMinutesInDay: number;
  readonly isBeingEdited: boolean;
  readonly onEdit: (entry: TaskWorklogEntry) => void;
  readonly onRequestDelete: (entry: TaskWorklogEntry) => void;
}) {
  const barPercent =
    maxMinutesInDay > 0
      ? Math.max((worklog.minutesSpent / maxMinutesInDay) * 100, 6)
      : 0;
  return (
    <div
      className={`flex items-start gap-3 py-2 ${
        isBeingEdited ? "rounded-md bg-primary/5" : ""
      }`}
    >
      <div className="flex w-20 shrink-0 flex-col items-start gap-1 pt-0.5">
        <span className="text-sm font-semibold tabular-nums">
          {formatDurationShort(worklog.minutesSpent)}
        </span>
        <div
          className="h-1 w-full overflow-hidden rounded-full bg-muted"
          aria-hidden
        >
          <div
            className="h-full bg-primary/70"
            style={{ width: `${barPercent}%` }}
          />
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Avatar className="h-5 w-5">
            <AvatarImage src={worklog.authorAvatarUrl ?? undefined} alt="" />
            <AvatarFallback className="text-[10px]">
              {(worklog.authorDisplayName ?? "?").slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span className="font-medium text-foreground">
            {worklog.authorDisplayName ?? "Unknown user"}
          </span>
          <span aria-hidden>·</span>
          <span className="tabular-nums">{formatClockTime(worklog.startedAt)}</span>
        </div>
        {worklog.description ? (
          <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
            {worklog.description}
          </p>
        ) : null}
      </div>
      {!readOnly ? (
        <div className="flex shrink-0 gap-1">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            aria-label="Edit work log entry"
            onClick={() => onEdit(worklog)}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
            aria-label="Delete work log entry"
            onClick={() => onRequestDelete(worklog)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function TaskWorklogPanel({
  task,
  readOnly,
  onSummaryChange,
}: {
  readonly task: TaskDTO;
  readonly readOnly: boolean;
  readonly onSummaryChange?: (summary: TaskTimeSummary) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [worklogs, setWorklogs] = useState<TaskWorklogEntry[]>([]);
  const [summary, setSummary] = useState<TaskTimeSummary>(buildFallbackSummary(task));
  const [editor, setEditor] = useState<EditorState>(() => freshEditorState());
  const [deleteTarget, setDeleteTarget] = useState<TaskWorklogEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const formContainerRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiClient.get<WorklogResponse>(
        API.TASK_WORKLOGS(task.id)
      );
      const nextSummary = response.summary ?? buildFallbackSummary(task);
      setWorklogs(response.worklogs ?? []);
      setSummary(nextSummary);
      onSummaryChange?.(nextSummary);
    } catch {
      setWorklogs([]);
      const fallback = buildFallbackSummary(task);
      setSummary(fallback);
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, [onSummaryChange, task]);

  useEffect(() => {
    setLoaded(false);
    setWorklogs([]);
    const fallback = buildFallbackSummary(task);
    setSummary(fallback);
    setEditor(freshEditorState());
    setDeleteTarget(null);
    setDeleting(false);
  }, [task.id]);

  useEffect(() => {
    setSummary(buildFallbackSummary(task));
  }, [
    task.loggedMinutes,
    task.originalEstimateMinutes,
    task.remainingEstimateMinutes,
    task.worklogCount,
  ]);

  useEffect(() => {
    if (loaded) return;
    void refresh();
  }, [loaded, refresh]);

  const dayGroups = useMemo(() => groupWorklogsByDay(worklogs), [worklogs]);

  const openEditEditor = (worklog: TaskWorklogEntry) => {
    setEditor({
      timeSpent: minutesToDurationInput(worklog.minutesSpent),
      startedAt: toDateTimeLocalValue(worklog.startedAt),
      description: worklog.description ?? "",
      error: null,
      saving: false,
      editingWorklogId: worklog.id,
    });
    requestAnimationFrame(() => {
      formContainerRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });
  };

  const cancelEdit = () => {
    setEditor(freshEditorState());
  };

  const saveWorklog = async () => {
    const minutesSpent = parseDurationInputToMinutes(editor.timeSpent);
    if (!minutesSpent) {
      setEditor((current) => ({
        ...current,
        error: "Enter time spent like 1h 30m or 45m.",
      }));
      return;
    }

    if (!editor.startedAt) {
      setEditor((current) => ({
        ...current,
        error: "Choose when the work started.",
      }));
      return;
    }

    const body: WorklogMutationBody = {
      startedAt: new Date(editor.startedAt).toISOString(),
      minutesSpent,
      description: editor.description.trim()
        ? editor.description.trim()
        : null,
    };

    setEditor((current) => ({ ...current, saving: true, error: null }));
    try {
      if (editor.editingWorklogId) {
        await apiClient.patch(
          API.TASK_WORKLOG(task.id, editor.editingWorklogId),
          body
        );
        toast.success("Work log updated");
      } else {
        await apiClient.post(API.TASK_WORKLOGS(task.id), body);
        toast.success("Work logged");
      }
      setEditor(freshEditorState());
      await refresh();
    } catch (error) {
      setEditor((current) => ({
        ...current,
        saving: false,
        error:
          error instanceof Error ? error.message : "Failed to save work log",
      }));
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiClient.delete(API.TASK_WORKLOG(task.id, deleteTarget.id));
      if (editor.editingWorklogId === deleteTarget.id) {
        setEditor(freshEditorState());
      }
      toast.success("Work log deleted");
      setDeleteTarget(null);
      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to delete work log"
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-lg border bg-muted/10">
      <div className="border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <Clock3 className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Time tracking</h3>
          {summary.worklogCount > 0 ? (
            <span className="ml-auto text-xs text-muted-foreground">
              {summary.worklogCount}{" "}
              {summary.worklogCount === 1 ? "entry" : "entries"}
            </span>
          ) : null}
        </div>
      </div>

      <div className="space-y-4 p-4">
        <TimeProgressHero summary={summary} />

        {!readOnly ? (
          <div ref={formContainerRef}>
            <InlineWorklogForm
              editor={editor}
              setEditor={setEditor}
              onSubmit={() => void saveWorklog()}
              onCancelEdit={cancelEdit}
            />
          </div>
        ) : null}

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-muted-foreground" />
            <h4 className="text-sm font-semibold">Work log</h4>
          </div>

          {loading && !loaded ? (
            <div className="flex items-center justify-center rounded-lg border bg-background py-6">
              <LoadingSpinner size="sm" />
              <span className="ml-2 text-sm text-muted-foreground">
                Loading work logs…
              </span>
            </div>
          ) : dayGroups.length === 0 ? (
            <div className="rounded-lg border border-dashed bg-background px-4 py-8 text-center">
              <p className="text-sm font-medium">No work logged yet</p>
              <p className="mx-auto mt-1 max-w-xs text-xs text-muted-foreground">
                {readOnly
                  ? "Logged work will appear here in chronological order."
                  : "Enter the time you spent above and press Enter to log your first entry."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {dayGroups.map((group) => {
                const maxInDay = group.entries.reduce(
                  (max, entry) => Math.max(max, entry.minutesSpent),
                  0
                );
                return (
                  <div
                    key={group.key}
                    className="rounded-lg border bg-background"
                  >
                    <div className="flex items-center justify-between border-b px-3 py-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {formatDayGroupLabel(group.date)}
                      </span>
                      <span className="text-xs font-semibold tabular-nums">
                        {formatDurationShort(group.totalMinutes)}
                      </span>
                    </div>
                    <div className="divide-y px-3">
                      {group.entries.map((entry) => (
                        <WorklogHistoryEntry
                          key={entry.id}
                          worklog={entry}
                          readOnly={readOnly}
                          maxMinutesInDay={maxInDay}
                          isBeingEdited={editor.editingWorklogId === entry.id}
                          onEdit={openEditEditor}
                          onRequestDelete={setDeleteTarget}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(next) => {
          if (!next && !deleting) setDeleteTarget(null);
        }}
      >
        <DialogContent showCloseButton={!deleting}>
          <DialogHeader>
            <DialogTitle>Delete work log entry?</DialogTitle>
            <DialogDescription>
              {deleteTarget
                ? `This will remove ${formatDurationShort(
                    deleteTarget.minutesSpent
                  )} from the task total. This cannot be undone.`
                : "This cannot be undone."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={deleting}
              loadingText="Deleting…"
              onClick={() => void confirmDelete()}
            >
              Delete entry
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
