"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { History, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AsyncBoundary } from "@/components/loading";
import { API } from "@/lib/api-paths";
import type { TaskCommentItem } from "@/lib/comments/server";
import { TaskSheetSectionLabel } from "@/components/board/task-sheet-ui";
import { CommentHistoryDialog } from "@/components/board/CommentHistoryDialog";
import { MentionTextarea } from "@/components/mentions/MentionTextarea";
import { createTaskMentionSearch, type MentionSearchFn } from "@/components/mentions/search";
import { MENTIONS_ENABLED } from "@/lib/mentions/feature";
import { RichTextEditor } from "@/components/richtext/RichTextEditor";
import { RichTextContent } from "@/components/richtext/RichTextContent";
import { RICHTEXT_ENABLED } from "@/lib/richtext/feature";

function CommentsListSkeleton() {
  return (
    <div className="space-y-3 py-2" aria-hidden>
      {[1, 2, 3].map((i) => (
        <div key={i} className="flex gap-2">
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Focus the rich-text contenteditable or legacy textarea inside a composer root. */
function focusComposerRoot(root: HTMLElement | null) {
  if (!root) return;
  const editable = root.querySelector<HTMLElement>('[contenteditable="true"]');
  if (editable) {
    editable.focus();
    return;
  }
  root.querySelector<HTMLTextAreaElement>("textarea")?.focus();
}

/** Comment composer that picks the rich text editor or the legacy textarea. */
function CommentBody({
  value,
  onChange,
  search,
  placeholder,
  onSubmit,
  rootRef,
}: {
  readonly value: string;
  readonly onChange: (v: string) => void;
  readonly search: MentionSearchFn;
  readonly placeholder?: string;
  readonly onSubmit?: () => void;
  readonly rootRef?: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div ref={rootRef}>
      {RICHTEXT_ENABLED ? (
        <RichTextEditor
          value={value}
          onChange={onChange}
          search={search}
          mentionsEnabled={MENTIONS_ENABLED}
          placeholder={placeholder}
          onSubmitShortcut={onSubmit}
          ariaLabel="Comment"
        />
      ) : (
        <MentionTextarea
          value={value}
          onChange={onChange}
          search={search}
          mentionsEnabled={MENTIONS_ENABLED}
          rows={3}
          placeholder={placeholder}
          className="resize-none border-0 bg-background/80 text-sm shadow-none focus-visible:ring-1"
          onKeyDown={
            onSubmit
              ? (e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    onSubmit();
                  }
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const startD = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = (startToday.getTime() - startD.getTime()) / (1000 * 60 * 60 * 24);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(new Date(iso));
}

type DayGroup = { key: string; label: string; items: TaskCommentItem[] };

function groupByDay(items: TaskCommentItem[]): DayGroup[] {
  const map = new Map<string, DayGroup>();
  for (const item of items) {
    const key = item.createdAt.slice(0, 10);
    if (!map.has(key)) {
      map.set(key, { key, label: formatDayLabel(item.createdAt), items: [] });
    }
    map.get(key)!.items.push(item);
  }
  return Array.from(map.values());
}

export function TaskCommentsPanel({
  taskId,
  readOnly,
  currentUserId,
  canManageWorkspace = false,
  onCommentCountChange,
  showSectionLabel = true,
  autoFocusComposer = false,
  onAutoFocusConsumed,
}: {
  readonly taskId: string;
  readonly readOnly?: boolean;
  readonly currentUserId?: string | null;
  readonly canManageWorkspace?: boolean;
  readonly onCommentCountChange?: (count: number) => void;
  readonly showSectionLabel?: boolean;
  /** Scroll section into view; focus composer when not read-only. */
  readonly autoFocusComposer?: boolean;
  readonly onAutoFocusConsumed?: () => void;
}) {
  const [comments, setComments] = useState<TaskCommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [posting, setPosting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [historyCommentId, setHistoryCommentId] = useState<string | null>(null);

  const sectionRef = useRef<HTMLElement>(null);
  const composerRootRef = useRef<HTMLDivElement>(null);
  const didAutoFocusRef = useRef(false);

  const onCommentCountChangeRef = useRef(onCommentCountChange);
  const onAutoFocusConsumedRef = useRef(onAutoFocusConsumed);
  const lastReportedCountRef = useRef<number | null>(null);
  onCommentCountChangeRef.current = onCommentCountChange;
  onAutoFocusConsumedRef.current = onAutoFocusConsumed;

  const reportCount = useCallback((count: number) => {
    if (lastReportedCountRef.current === count) return;
    lastReportedCountRef.current = count;
    onCommentCountChangeRef.current?.(count);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(API.TASK_COMMENTS(taskId));
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setComments([]);
        setLoadError(data.error ?? "Could not load comments");
        return;
      }
      const list = data.comments ?? [];
      setComments(list);
      reportCount(list.length);
    } catch {
      setComments([]);
      setLoadError("Failed to load comments");
    } finally {
      setLoading(false);
    }
  }, [taskId, reportCount]);

  useEffect(() => {
    lastReportedCountRef.current = null;
    didAutoFocusRef.current = false;
  }, [taskId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!autoFocusComposer || didAutoFocusRef.current) return;
    didAutoFocusRef.current = true;
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (!readOnly) {
      const timer = window.setTimeout(() => {
        focusComposerRoot(composerRootRef.current);
        onAutoFocusConsumedRef.current?.();
      }, 150);
      return () => window.clearTimeout(timer);
    }
    onAutoFocusConsumedRef.current?.();
  }, [autoFocusComposer, readOnly, taskId]);

  const groups = useMemo(() => groupByDay(comments), [comments]);
  const mentionSearch = useMemo(() => createTaskMentionSearch(taskId), [taskId]);

  const postComment = async () => {
    const body = draft.trim();
    if (!body) return;
    setPosting(true);
    try {
      const res = await fetch(API.TASK_COMMENTS(taskId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to post");
      const list = data.comments ?? [];
      setComments(list);
      reportCount(list.length);
      setDraft("");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to post comment");
    } finally {
      setPosting(false);
    }
  };

  const saveEdit = async (commentId: string) => {
    const body = editBody.trim();
    if (!body || savingId) return;
    setSavingId(commentId);
    try {
      const res = await fetch(API.TASK_COMMENT(taskId, commentId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update");
      const list = data.comments ?? [];
      setComments(list);
      reportCount(list.length);
      setEditingId(null);
      setEditBody("");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to update comment");
    } finally {
      setSavingId(null);
    }
  };

  const deleteComment = async (commentId: string) => {
    if (deletingId) return;
    setDeletingId(commentId);
    try {
      const res = await fetch(API.TASK_COMMENT(taskId, commentId), { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to delete");
      const list = data.comments ?? [];
      setComments(list);
      reportCount(list.length);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to delete comment");
    } finally {
      setDeletingId(null);
    }
  };

  const canEdit = (c: TaskCommentItem) =>
    !readOnly && currentUserId && c.authorUserId === currentUserId;

  const canDelete = (c: TaskCommentItem) =>
    !readOnly &&
    currentUserId &&
    (c.authorUserId === currentUserId || canManageWorkspace);

  return (
    <section ref={sectionRef} className="space-y-4" aria-label="Comments">
      {showSectionLabel ? (
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <TaskSheetSectionLabel>Comments</TaskSheetSectionLabel>
          {!loading && !loadError ? (
            <span className="text-xs text-muted-foreground">· {comments.length}</span>
          ) : null}
        </div>
      ) : null}
      {!readOnly ? (
        <div className="space-y-2 rounded-lg bg-muted/40 p-3">
          <CommentBody
            rootRef={composerRootRef}
            placeholder="Write a comment… use @ to mention a member or customer"
            value={draft}
            onChange={setDraft}
            search={mentionSearch}
            onSubmit={() => void postComment()}
          />
          <Button
            type="button"
            size="sm"
            disabled={!draft.trim() || posting}
            loading={posting}
            loadingText="Posting…"
            onClick={() => void postComment()}
          >
            Post comment
          </Button>
        </div>
      ) : null}
      <AsyncBoundary
        isLoading={loading}
        isError={Boolean(loadError)}
        error={loadError ? new Error(loadError) : null}
        skeleton={<CommentsListSkeleton />}
        isEmpty={!loading && !loadError && comments.length === 0}
        empty={
          <p className="text-sm text-muted-foreground">
            No comments yet — start the conversation
          </p>
        }
        errorFallback={
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-3 text-sm">
            <p className="text-destructive">{loadError}</p>
            <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
              Retry
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {groups.map((group) => (
            <div key={group.key}>
              <p className="mb-2 text-xs font-medium text-muted-foreground">{group.label}</p>
              <ul className="space-y-3">
                {group.items.map((c) => {
                  const isEditing = editingId === c.id;
                  const isSaving = savingId === c.id;
                  const isDeleting = deletingId === c.id;
                  const rowBusy = Boolean(savingId || deletingId);
                  return (
                    <li key={c.id} className="flex gap-2">
                      <Avatar className="h-8 w-8 shrink-0">
                        <AvatarImage src={c.authorAvatarUrl ?? undefined} />
                        <AvatarFallback className="text-[10px]">
                          {(c.authorDisplayName ?? "?").slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-sm font-medium">
                            {c.authorDisplayName ?? "Unknown"}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {formatTime(c.createdAt)}
                            {c.updatedAt ? " · edited" : ""}
                          </span>
                        </div>
                        {isEditing ? (
                          <div className="mt-1 space-y-2">
                            <CommentBody
                              value={editBody}
                              onChange={setEditBody}
                              search={mentionSearch}
                              onSubmit={() => void saveEdit(c.id)}
                            />
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => void saveEdit(c.id)}
                                loading={isSaving}
                                loadingText="Saving…"
                                disabled={!editBody.trim()}
                              >
                                Save
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isSaving}
                                onClick={() => {
                                  setEditingId(null);
                                  setEditBody("");
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <RichTextContent
                            value={c.body}
                            className="mt-0.5 block text-sm text-foreground/90"
                          />
                        )}
                        {!isEditing && (canEdit(c) || canDelete(c) || !readOnly) ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {canEdit(c) ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                disabled={rowBusy}
                                onClick={() => {
                                  setEditingId(c.id);
                                  setEditBody(c.body);
                                }}
                              >
                                <Pencil className="mr-1 h-3 w-3" />
                                Edit
                              </Button>
                            ) : null}
                            {!readOnly ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                disabled={rowBusy}
                                onClick={() => setHistoryCommentId(c.id)}
                              >
                                <History className="mr-1 h-3 w-3" />
                                History
                              </Button>
                            ) : null}
                            {canDelete(c) ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                                onClick={() => void deleteComment(c.id)}
                                loading={isDeleting}
                                loadingText="Deleting…"
                                disabled={rowBusy && !isDeleting}
                              >
                                <Trash2 className="mr-1 h-3 w-3" />
                                Delete
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </AsyncBoundary>
      {historyCommentId ? (
        <CommentHistoryDialog
          open={Boolean(historyCommentId)}
          onOpenChange={(open) => {
            if (!open) setHistoryCommentId(null);
          }}
          taskId={taskId}
          commentId={historyCommentId}
        />
      ) : null}
    </section>
  );
}
