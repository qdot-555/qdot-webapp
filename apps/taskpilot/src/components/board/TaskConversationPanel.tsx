"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type RefObject } from "react";
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Globe,
  History,
  Lock,
  Paperclip,
  Pencil,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AsyncBoundary } from "@/components/loading";
import { API } from "@/lib/api-paths";
import type { ConversationMessageDto } from "@/lib/conversation/server";
import type { AudienceOption, ConversationAudience } from "@/lib/conversation/boundaries";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TaskSheetSectionLabel } from "@/components/board/task-sheet-ui";
import { MessageHistoryDialog } from "@/components/board/MessageHistoryDialog";
import { MentionTextarea } from "@/components/mentions/MentionTextarea";
import { createTaskMentionSearch, type MentionSearchFn } from "@/components/mentions/search";
import { MENTIONS_ENABLED } from "@/lib/mentions/feature";
import { RichTextEditor } from "@/components/richtext/RichTextEditor";
import { RichTextContent } from "@/components/richtext/RichTextContent";
import { RICHTEXT_ENABLED } from "@/lib/richtext/feature";
import { AttachmentLink } from "@/components/board/AttachmentLink";
import { FilePreviewDialog } from "@/components/files/FilePreviewDialog";
import { StorageUploadHint } from "@/components/board/StorageUploadHint";
import { cn } from "@/lib/utils";

function ConversationListSkeleton() {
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

function focusComposerRoot(root: HTMLElement | null) {
  if (!root) return;
  const editable = root.querySelector<HTMLElement>('[contenteditable="true"]');
  if (editable) {
    editable.focus();
    return;
  }
  root.querySelector<HTMLTextAreaElement>("textarea")?.focus();
}

function MessageBody({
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
          ariaLabel="Conversation message"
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

type DayGroup = { key: string; label: string; items: ConversationMessageDto[] };

function groupByDay(items: ConversationMessageDto[]): DayGroup[] {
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

type PendingFile = {
  id: string;
  file: File;
  stagingToken?: string;
  fileName: string;
  sizeBytes: number;
  contentType: string | null;
};

function filesFromDataTransfer(dt: DataTransfer): File[] {
  const fromList = Array.from(dt.files ?? []);
  if (fromList.length > 0) return fromList.filter((f) => f.size > 0);
  const fromItems: File[] = [];
  for (const item of Array.from(dt.items ?? [])) {
    if (item.kind === "file") {
      const file = item.getAsFile();
      if (file && file.size > 0) fromItems.push(file);
    }
  }
  return fromItems;
}

function isFileDrag(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  return Array.from(dt.types).includes("Files");
}

async function uploadConversationFile(taskId: string, file: File): Promise<PendingFile> {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(API.TASK_CONVERSATION_UPLOAD(taskId), {
    method: "POST",
    body: fd,
    credentials: "include",
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    file?: {
      stagingToken?: string;
      fileName: string;
      sizeBytes: number;
      contentType?: string | null;
    };
  };
  if (!res.ok || !data.ok || !data.file?.stagingToken) {
    throw new Error(data.error || "Upload failed");
  }
  return {
    id: crypto.randomUUID(),
    file,
    stagingToken: data.file.stagingToken,
    fileName: data.file.fileName,
    sizeBytes: data.file.sizeBytes,
    contentType: data.file.contentType ?? file.type ?? null,
  };
}

function getAudienceBadge(audience?: string | null) {
  switch (audience) {
    case "upstream":
      return {
        label: "To Project Lead",
        icon: <ArrowUp className="h-3 w-3 text-sky-600 dark:text-sky-400" />,
        className:
          "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/60 dark:text-sky-300",
      };
    case "downstream":
      return {
        label: "To Collaborators",
        icon: <ArrowDown className="h-3 w-3 text-amber-600 dark:text-amber-400" />,
        className:
          "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-300",
      };
    case "customer":
      return {
        label: "Customer Channel",
        icon: <User className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />,
        className:
          "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-300",
      };
    case "internal":
      return {
        label: "Internal Team",
        icon: <Building2 className="h-3 w-3 text-purple-600 dark:text-purple-400" />,
        className:
          "border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-800/60 dark:bg-purple-950/60 dark:text-purple-300",
      };
    default:
      return null;
  }
}

export function TaskConversationPanel({
  taskId,
  readOnly,
  currentUserId,
  canManageWorkspace = false,
  onMessageCountChange,
  showSectionLabel = true,
  autoFocusComposer = false,
  onAutoFocusConsumed,
  focusMessageId,
  audienceHint,
}: {
  readonly taskId: string;
  /** Shown instead of the audience picker when there is only one audience (e.g. a collaboration). */
  readonly audienceHint?: string;
  readonly readOnly?: boolean;
  readonly currentUserId?: string | null;
  readonly canManageWorkspace?: boolean;
  readonly onMessageCountChange?: (count: number) => void;
  readonly showSectionLabel?: boolean;
  readonly autoFocusComposer?: boolean;
  readonly onAutoFocusConsumed?: () => void;
  readonly focusMessageId?: string | null;
}) {
  const [messages, setMessages] = useState<ConversationMessageDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [posting, setPosting] = useState(false);
  const [audienceOptions, setAudienceOptions] = useState<AudienceOption[]>([]);
  const [selectedAudience, setSelectedAudience] = useState<ConversationAudience>("all");
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [fileDragActive, setFileDragActive] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [historyMessageId, setHistoryMessageId] = useState<string | null>(null);
  const [hasMoreBefore, setHasMoreBefore] = useState(false);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [preview, setPreview] = useState<{
    fileName: string;
    previewUrl: string;
    downloadUrl: string;
    previewMode: "image" | "pdf";
    storageProvider?: string;
    externalUrl?: string | null;
  } | null>(null);

  const sectionRef = useRef<HTMLElement>(null);
  const composerRootRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const didAutoFocusRef = useRef(false);
  const dropRef = useRef<HTMLDivElement>(null);
  const fileDragDepthRef = useRef(0);

  const onCountRef = useRef(onMessageCountChange);
  const onAutoFocusConsumedRef = useRef(onAutoFocusConsumed);
  const lastReportedCountRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    onCountRef.current = onMessageCountChange;
    onAutoFocusConsumedRef.current = onAutoFocusConsumed;
  });

  const reportCount = useCallback((count: number) => {
    if (lastReportedCountRef.current === count) return;
    lastReportedCountRef.current = count;
    onCountRef.current?.(count);
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(API.TASK_CONVERSATION_MESSAGES(taskId), { signal });
      const data = await res.json();
      if (signal?.aborted) return;
      if (!res.ok || !data.ok) {
        setMessages([]);
        setLoadError(data.error ?? "Could not load conversation");
        return;
      }
      const list = (data.messages ?? []) as ConversationMessageDto[];
      setMessages(list);
      if (data.audienceOptions && Array.isArray(data.audienceOptions)) {
        const options = data.audienceOptions as AudienceOption[];
        setAudienceOptions(options);
        // An audience that is no longer offered (e.g. the customer was removed) falls back to everyone.
        setSelectedAudience((cur) => (options.some((o) => o.value === cur) ? cur : "all"));
      }
      setHasMoreBefore(Boolean(data.hasMoreBefore));
      setNextBefore(data.nextBefore ?? null);
      reportCount(list.length);
    } catch (e) {
      // The panel closed (or switched task) before the answer came: nothing to show.
      if ((e as Error)?.name === "AbortError" || signal?.aborted) return;
      setMessages([]);
      setLoadError("Failed to load conversation");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [taskId, reportCount]);

  useEffect(() => {
    lastReportedCountRef.current = null;
    didAutoFocusRef.current = false;
  }, [taskId]);

  useEffect(() => {
    const request = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- REST fetch per task; load() flags loading before the request
    void load(request.signal);
    return () => request.abort();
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

  useEffect(() => {
    if (!focusMessageId) return;
    const el = document.getElementById(`conversation-msg-${focusMessageId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusMessageId, messages]);

  const groups = useMemo(() => groupByDay(messages), [messages]);
  // Suggestions follow the audience: only people who will read the message are offered.
  const mentionSearch = useMemo(() => createTaskMentionSearch(taskId, 6, selectedAudience), [taskId, selectedAudience]);
  const editingAudience = messages.find((x) => x.id === editingId)?.targetAudience ?? "all";
  const editMentionSearch = useMemo(
    () => createTaskMentionSearch(taskId, 6, editingAudience),
    [taskId, editingAudience]
  );

  const loadOlder = async () => {
    if (!nextBefore || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const url = `${API.TASK_CONVERSATION_MESSAGES(taskId)}?before=${encodeURIComponent(nextBefore)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load");
      const older = (data.messages ?? []) as ConversationMessageDto[];
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...older.filter((m) => !seen.has(m.id)), ...prev];
      });
      setHasMoreBefore(Boolean(data.hasMoreBefore));
      setNextBefore(data.nextBefore ?? null);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to load older messages");
    } finally {
      setLoadingOlder(false);
    }
  };

  const canSend = Boolean(draft.trim() || pendingFiles.length > 0);

  const postMessage = async () => {
    if (!canSend || posting) return;
    setPosting(true);
    try {
      const res = await fetch(API.TASK_CONVERSATION_MESSAGES(taskId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: draft,
          targetAudience: selectedAudience,
          attachments: pendingFiles.map((f) => ({
            stagingToken: f.stagingToken,
            fileName: f.fileName,
            sizeBytes: f.sizeBytes,
            contentType: f.contentType,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to send");
      if (data.message) {
        setMessages((prev) => [...prev.filter((m) => m.id !== data.message.id), data.message]);
      } else {
        await load();
      }
      setDraft("");
      setPendingFiles([]);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to send message");
    } finally {
      setPosting(false);
    }
  };

  const onPickFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.size > 0);
    if (list.length === 0) return;
    setAttaching(true);
    try {
      for (const file of list) {
        try {
          const uploaded = await uploadConversationFile(taskId, file);
          setPendingFiles((prev) => [...prev, uploaded]);
        } catch (e: unknown) {
          toast.error(e instanceof Error ? e.message : `Failed to attach ${file.name}`);
        }
      }
    } finally {
      setAttaching(false);
    }
  };

  const clearFileDrag = () => {
    fileDragDepthRef.current = 0;
    setFileDragActive(false);
  };

  const onComposerDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    fileDragDepthRef.current += 1;
    setFileDragActive(true);
  };

  const onComposerDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
  };

  const onComposerDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
    if (fileDragDepthRef.current === 0) setFileDragActive(false);
  };

  const onComposerDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    clearFileDrag();
    const dropped = filesFromDataTransfer(e.dataTransfer);
    if (dropped.length > 0) void onPickFiles(dropped);
  };

  const saveEdit = async (messageId: string) => {
    const body = editBody.trim();
    if (!body || savingId) return;
    setSavingId(messageId);
    try {
      const res = await fetch(API.TASK_CONVERSATION_MESSAGE(taskId, messageId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update");
      if (data.messages) {
        setMessages(data.messages);
      } else {
        await load();
      }
      setEditingId(null);
      setEditBody("");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to update message");
    } finally {
      setSavingId(null);
    }
  };

  const deleteMessage = async (messageId: string) => {
    if (deletingId) return;
    setDeletingId(messageId);
    try {
      const res = await fetch(API.TASK_CONVERSATION_MESSAGE(taskId, messageId), { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to delete");
      if (data.messages) {
        setMessages(data.messages);
        reportCount(data.messages.length);
      } else {
        await load();
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to delete message");
    } finally {
      setDeletingId(null);
    }
  };

  const canEdit = (m: ConversationMessageDto) =>
    !readOnly && currentUserId && m.author.id === currentUserId;

  const canDelete = (m: ConversationMessageDto) =>
    !readOnly && currentUserId && (m.author.id === currentUserId || canManageWorkspace);

  return (
    <section ref={sectionRef} className="flex flex-col gap-3" aria-label="Conversation">
      {showSectionLabel ? (
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <TaskSheetSectionLabel>Conversation</TaskSheetSectionLabel>
          {!loading && !loadError ? (
            <span className="text-xs text-muted-foreground">· {messages.length}</span>
          ) : null}
        </div>
      ) : null}

      <div className="max-h-[min(22rem,45vh)] min-h-0 space-y-3 overflow-y-auto overscroll-contain pr-1">
        {hasMoreBefore ? (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-xs"
              loading={loadingOlder}
              onClick={() => void loadOlder()}
            >
              Load older messages
            </Button>
          </div>
        ) : null}
        <AsyncBoundary
          isLoading={loading}
          isError={Boolean(loadError)}
          error={loadError ? new Error(loadError) : null}
          skeleton={<ConversationListSkeleton />}
          isEmpty={!loading && !loadError && messages.length === 0}
          empty={
            <p className="text-sm text-muted-foreground">
              {readOnly
                ? "No messages."
                : "Start the conversation. Use @ to mention someone, and attach files from the composer."}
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
                <p className="mb-2 text-center text-xs font-medium text-muted-foreground">{group.label}</p>
                <ul className="space-y-2">
                  {group.items.map((m, idx) => {
                    const prev = group.items[idx - 1];
                    const grouped = prev?.author.id === m.author.id;
                    const mine = currentUserId === m.author.id;
                    const isEditing = editingId === m.id;
                    const isSaving = savingId === m.id;
                    const isDeleting = deletingId === m.id;
                    const rowBusy = Boolean(savingId || deletingId);
                    return (
                      <li
                        key={m.id}
                        id={`conversation-msg-${m.id}`}
                        className={cn("flex gap-2", mine ? "flex-row-reverse" : "flex-row")}
                      >
                        {grouped ? (
                          <div className="h-8 w-8 shrink-0" />
                        ) : (
                          <Avatar className="h-8 w-8 shrink-0">
                            <AvatarImage src={m.author.avatarUrl ?? undefined} />
                            <AvatarFallback className="text-[10px]">
                              {(m.author.displayName ?? "?").slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                        )}
                        <div className={cn("min-w-0 max-w-[85%] flex-1", mine && "text-right")}>
                          {!grouped ? (
                            <div
                              className={cn(
                                "flex flex-wrap items-baseline gap-x-2 gap-y-0.5",
                                mine && "justify-end"
                              )}
                            >
                              <span className="text-sm font-medium">
                                {mine ? "You" : (m.author.displayName ?? "Unknown")}
                              </span>
                              <span className="text-[10px] text-muted-foreground">
                                {formatTime(m.createdAt)}
                                {m.edited ? " · edited" : ""}
                              </span>
                              {(() => {
                                if (!mine) return null;
                                const badge = getAudienceBadge(m.targetAudience);
                                if (!badge) return null;
                                return (
                                  <span
                                    className={cn(
                                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border shadow-2xs",
                                      badge.className
                                    )}
                                  >
                                    {badge.icon}
                                    {badge.label}
                                  </span>
                                );
                              })()}
                            </div>
                          ) : null}
                          {isEditing ? (
                            <div className="mt-1 space-y-2 text-left">
                              <MessageBody
                                value={editBody}
                                onChange={setEditBody}
                                search={editMentionSearch}
                                onSubmit={() => void saveEdit(m.id)}
                              />
                              <div className="flex gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => void saveEdit(m.id)}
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
                            <div
                              className={cn(
                                "mt-0.5 rounded-2xl px-3 py-2 text-left text-sm",
                                mine ? "ml-auto bg-primary/10" : "bg-muted/60"
                              )}
                            >
                              {m.body ? (
                                <RichTextContent value={m.body} className="block text-foreground/90" />
                              ) : null}
                              {m.attachments.length > 0 ? (
                                <ul className="mt-2 space-y-1">
                                  {m.attachments.map((a) => (
                                    <li key={a.id}>
                                      <AttachmentLink
                                        fileName={a.fileName}
                                        downloadUrl={a.downloadUrl}
                                        contentType={a.contentType}
                                        storageProvider={a.storageProvider}
                                        externalUrl={a.externalUrl}
                                        onPreview={(p) => setPreview(p)}
                                      />
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                            </div>
                          )}
                          {!isEditing && (canEdit(m) || canDelete(m) || !readOnly) ? (
                            <div
                              className={cn(
                                "mt-0.5 flex flex-wrap gap-1 opacity-0 transition-opacity hover:opacity-100 focus-within:opacity-100",
                                mine && "justify-end"
                              )}
                            >
                              {canEdit(m) ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs"
                                  disabled={rowBusy}
                                  onClick={() => {
                                    setEditingId(m.id);
                                    setEditBody(m.body);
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
                                  onClick={() => setHistoryMessageId(m.id)}
                                >
                                  <History className="mr-1 h-3 w-3" />
                                  History
                                </Button>
                              ) : null}
                              {canDelete(m) ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                                  onClick={() => void deleteMessage(m.id)}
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
      </div>

      {!readOnly ? (
        <div
          ref={dropRef}
          className={cn(
            "relative z-0 shrink-0 space-y-2 rounded-lg border border-dashed bg-muted/40 p-3",
            fileDragActive && "border-primary bg-primary/5"
          )}
          onDragEnter={onComposerDragEnter}
          onDragOver={onComposerDragOver}
          onDragLeave={onComposerDragLeave}
          onDrop={onComposerDrop}
          onDragEnterCapture={onComposerDragEnter}
          onDragOverCapture={onComposerDragOver}
          onDropCapture={onComposerDrop}
        >
          {fileDragActive ? (
            <div
              className="absolute inset-0 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-background/85 text-sm font-medium text-primary"
              aria-hidden
            >
              <span className="inline-flex items-center gap-2">
                <Upload className="h-4 w-4" />
                Drop files to attach
              </span>
            </div>
          ) : null}
          <MessageBody
            rootRef={composerRootRef}
            placeholder="Write a message… @mention or attach a file"
            value={draft}
            onChange={setDraft}
            search={mentionSearch}
            onSubmit={() => void postMessage()}
          />
          {pendingFiles.length > 0 ? (
            <ul className="flex flex-wrap gap-1">
              {pendingFiles.map((f) => (
                <li
                  key={f.id}
                  className="inline-flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-xs"
                >
                  {f.fileName}
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => setPendingFiles((prev) => prev.filter((p) => p.id !== f.id))}
                    aria-label={`Remove ${f.fileName}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              className="sr-only"
              multiple
              onChange={(e) => {
                if (e.target.files) void onPickFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5"
              disabled={attaching || posting}
              loading={attaching}
              loadingText="Attaching…"
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip className="h-3.5 w-3.5" />
              Attach files
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8"
              disabled={!canSend || posting || attaching}
              loading={posting}
              loadingText="Sending…"
              onClick={() => void postMessage()}
            >
              Send
            </Button>
            {audienceOptions.length > 1 ? (
              <div className="flex items-center gap-1.5 ml-auto">
                <span className="text-[11px] font-medium text-muted-foreground">To:</span>
                <Select
                  value={selectedAudience}
                  onValueChange={(val) => setSelectedAudience(val as ConversationAudience)}
                  disabled={posting}
                >
                  <SelectTrigger className="h-8 w-auto min-w-[150px] max-w-[240px] text-xs font-medium border-border/80 bg-background/90 shadow-2xs">
                    <SelectValue placeholder="Audience" />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {audienceOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value} className="text-xs">
                        <div className="flex flex-col text-left py-0.5">
                          <span className="font-medium text-foreground">{opt.label}</span>
                          <span className="text-[10px] text-muted-foreground">{opt.description}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : audienceHint ? (
              <span className="ml-auto text-[11px] text-muted-foreground">{audienceHint}</span>
            ) : null}
            <span className="text-xs text-muted-foreground">
              Or drag and drop files here
            </span>
          </div>
          <StorageUploadHint />
        </div>
      ) : null}

      {historyMessageId ? (
        <MessageHistoryDialog
          open={Boolean(historyMessageId)}
          onOpenChange={(open) => {
            if (!open) setHistoryMessageId(null);
          }}
          taskId={taskId}
          messageId={historyMessageId}
        />
      ) : null}
      {preview ? (
        <FilePreviewDialog
          open
          onOpenChange={(open) => {
            if (!open) setPreview(null);
          }}
          fileName={preview.fileName}
          previewMode={preview.previewMode}
          previewUrl={preview.previewUrl}
          downloadUrl={preview.downloadUrl}
          storageProvider={preview.storageProvider}
          externalUrl={preview.externalUrl}
        />
      ) : null}
    </section>
  );
}
