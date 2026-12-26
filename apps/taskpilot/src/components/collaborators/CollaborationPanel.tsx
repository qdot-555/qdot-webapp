"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, History, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { ColumnDTO, TaskDTO } from "@/components/board/board-types";
import { TaskConversationPanel } from "@/components/board/TaskConversationPanel";
import { DescriptionAttachmentsCumulative } from "@/components/board/DescriptionAttachmentsCumulative";
import { RichTextEditor } from "@/components/richtext/RichTextEditor";
import { RichTextContent } from "@/components/richtext/RichTextContent";
import { createTaskMentionSearch } from "@/components/mentions/search";
import { MENTIONS_ENABLED } from "@/lib/mentions/feature";
import { RICHTEXT_ENABLED } from "@/lib/richtext/feature";
import type { CollaborationHistoryEntry } from "@/lib/tasks/collaboration-history";

const PRIORITIES = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
] as const;

interface CollaborationPanelProps {
  /** The collaboration task (the pair's shared record). */
  task: TaskDTO;
  columns: ColumnDTO[];
  partnerName: string;
  currentUserId: string;
  /** Fields the server lets this caller change; absent means all. */
  editableFields?: string[];
  /** False once the collaboration has ended: its record is read-only. */
  open: boolean;
  /** After a change: reload what shows the collaboration (this page, the buttons on the original). */
  onChanged: () => void;
}

async function patchTask(taskId: string, body: Record<string, unknown>) {
  const res = await fetch(`/api/tasks/${taskId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || "Could not save");
}

/**
 * The collaboration as the organization that started it works with it, next to its original:
 * where the partner is (its column), what was asked (the brief, collapsed), and what the two
 * organizations share (conversation, files, history). Not a second copy of the task: no
 * second Save, time tracking, assignees or escalation here.
 */
export function CollaborationPanel({ task, columns, partnerName, currentUserId, editableFields, open, onChanged }: CollaborationPanelProps) {
  const editable = useMemo(() => (editableFields ? new Set(editableFields) : null), [editableFields]);
  const may = (field: string) => open && (!editable || editable.has(field));
  const [busy, setBusy] = useState(false);
  const [columnId, setColumnId] = useState(task.columnId);

  const save = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      await patchTask(task.id, body);
      toast.success(done);
      onChanged();
      return true;
    } catch (err) {
      toast.error((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const moveTo = async (col: ColumnDTO) => {
    if (col.id === columnId) return;
    const previous = columnId;
    setColumnId(col.id);
    if (!(await save({ columnId: col.id }, `Moved to ${col.name}`))) setColumnId(previous);
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto" data-testid="collaboration-panel">
      <div className="space-y-6 p-4 sm:p-5">
        <section aria-label="Where the collaboration is">
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Column</h3>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Column">
            {columns.map((col) => (
              <button
                key={col.id}
                type="button"
                role="radio"
                aria-checked={col.id === columnId}
                disabled={busy || !may("columnId")}
                onClick={() => void moveTo(col)}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-default",
                  col.id === columnId
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200"
                    : "border-border text-muted-foreground enabled:hover:bg-muted enabled:hover:text-foreground"
                )}
              >
                {col.name}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            {partnerName} sees the same columns. Either of you can move it.
          </p>
        </section>

        <section className="grid gap-3 sm:grid-cols-2" aria-label="Priority and due date">
          <label className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Priority</span>
            <Select
              value={task.priority ?? "medium"}
              disabled={busy || !may("priority")}
              onValueChange={(priority) => void save({ priority }, "Priority saved")}
            >
              <SelectTrigger className="h-8 text-sm" aria-label="Priority">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORITIES.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Due date</span>
            <Input
              type="date"
              className="h-8 text-sm"
              aria-label="Due date"
              defaultValue={task.dueDate ? task.dueDate.slice(0, 10) : ""}
              disabled={busy || !may("dueDate")}
              onChange={(e) => void save({ dueDate: e.target.value || null }, e.target.value ? "Due date saved" : "Due date cleared")}
            />
          </label>
        </section>

        <Brief task={task} partnerName={partnerName} canEdit={may("title") || may("description")} canEditTitle={may("title")} onSave={save} busy={busy} />

        <section aria-label="Conversation">
          <TaskConversationPanel
            taskId={task.id}
            currentUserId={currentUserId}
            readOnly={!open}
            audienceHint={`Visible to your team and ${partnerName}`}
          />
        </section>

        {/* Labels itself, and shows nothing until there is a file. */}
        <section aria-label="Shared files">
          <DescriptionAttachmentsCumulative taskId={task.id} />
        </section>

        <CollaborationHistory taskId={task.id} />
      </div>
    </div>
  );
}

/** What was asked of the partner: collapsed, since the original next to it says the same. */
function Brief({
  task,
  partnerName,
  canEdit,
  canEditTitle,
  busy,
  onSave,
}: {
  task: TaskDTO;
  partnerName: string;
  canEdit: boolean;
  canEditTitle: boolean;
  busy: boolean;
  onSave: (body: Record<string, unknown>, done: string) => Promise<boolean>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const search = useMemo(() => createTaskMentionSearch(task.id), [task.id]);

  const startEditing = () => {
    setTitle(task.title);
    setDescription(task.description ?? "");
    setExpanded(true);
    setEditing(true);
  };
  const submit = async () => {
    const body: Record<string, unknown> = {};
    if (canEditTitle && title.trim() && title.trim() !== task.title) body.title = title.trim();
    if ((description || null) !== (task.description || null)) body.description = description || null;
    if (Object.keys(body).length === 0) return setEditing(false);
    if (await onSave(body, "Brief saved")) setEditing(false);
  };

  return (
    <section className="rounded-lg border border-border" aria-label="Brief">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 items-center gap-1.5 text-left text-xs font-medium text-foreground"
          aria-expanded={expanded}
        >
          {expanded ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
          <span className="truncate">Brief sent to {partnerName}</span>
        </button>
        {canEdit && !editing && (
          <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={startEditing}>
            <Pencil className="h-3 w-3" />
            Edit brief
          </Button>
        )}
      </div>
      {expanded && (
        <div className="space-y-3 border-t border-border px-3 py-3">
          {editing ? (
            <>
              <Input
                value={title}
                maxLength={200}
                disabled={!canEditTitle || busy}
                onChange={(e) => setTitle(e.target.value)}
                aria-label="Brief title"
                className="h-8 text-sm"
              />
              {RICHTEXT_ENABLED ? (
                <RichTextEditor
                  value={description}
                  onChange={setDescription}
                  search={search}
                  mentionsEnabled={MENTIONS_ENABLED}
                  ariaLabel="Brief description"
                  placeholder={`What ${partnerName} should know`}
                />
              ) : (
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} aria-label="Brief description" />
              )}
              <p className="text-[11px] text-muted-foreground">
                Changes only what {partnerName} sees. The original stays as it is.
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)} disabled={busy}>
                  Cancel
                </Button>
                <Button type="button" size="sm" onClick={() => void submit()} disabled={busy}>
                  Save brief
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-foreground">{task.title}</p>
              {task.description ? (
                <RichTextContent value={task.description} className="text-sm text-muted-foreground" />
              ) : (
                <p className="text-sm text-muted-foreground">No description.</p>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

/** The pair's record of the collaboration, loaded when opened. */
function CollaborationHistory({ taskId }: { taskId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [entries, setEntries] = useState<CollaborationHistoryEntry[] | null>(null);

  useEffect(() => {
    if (!expanded) return;
    const request = new AbortController();
    fetch(`/api/tasks/${taskId}/collaboration-history`, { credentials: "include", signal: request.signal })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Could not load the history");
        setEntries(data.history);
      })
      .catch((err) => {
        if ((err as Error)?.name !== "AbortError") toast.error((err as Error).message);
      });
    return () => request.abort();
  }, [expanded, taskId]);

  return (
    <section aria-label="History">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
        aria-expanded={expanded}
        data-testid="collaboration-history-toggle"
      >
        <History className="h-3.5 w-3.5" />
        History
        {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
      </button>
      {expanded && (
        <ol className="mt-2 space-y-2 border-l border-border pl-3" data-testid="collaboration-history">
          {entries === null ? (
            <li className="text-xs text-muted-foreground">Loading…</li>
          ) : entries.length === 0 ? (
            <li className="text-xs text-muted-foreground">Nothing yet.</li>
          ) : (
            entries.map((e) => (
              <li key={e.id} className="text-xs">
                <p className="text-foreground">{e.text}</p>
                {e.reason && <p className="text-muted-foreground">Reason: {e.reason}</p>}
                <p className="text-[11px] text-muted-foreground">
                  {[e.actorName, e.actorOrgName].filter(Boolean).join(" · ")}
                  {e.actorName || e.actorOrgName ? " · " : ""}
                  {new Date(e.at).toLocaleString()}
                </p>
              </li>
            ))
          )}
        </ol>
      )}
    </section>
  );
}
