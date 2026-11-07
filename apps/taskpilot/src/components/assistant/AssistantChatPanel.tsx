"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  FileText,
  LayoutGrid,
  PanelLeft,
  PanelRight,
  Plus,
  Sparkles,
  Store,
  Trash2,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CapabilityAnswer,
  DataAnswerCard,
  NoAnswer,
  PlanCard,
  ProseAnswer,
  ResultCard,
  TopicAnswer,
  UnreadFiles,
} from "@/components/dashboard/assistant/AnswerCards";
import {
  AttachButton,
  AttachmentChips,
} from "@/components/dashboard/assistant/AttachmentBar";
import CompactHowItWorks from "@/components/assistant/CompactHowItWorks";
import Loader from "@/components/ChatUI/Loader";
import ModeSwitcher from "@/components/ChatUI/ModeSwitcher";
import ThreadInspector from "@/components/ChatUI/ThreadInspector";
import ThreadSidebar from "@/components/ChatUI/ThreadSidebar";
import {
  CHAT_VIEW_LABEL,
  chatFrameClass,
  type AssistantThread,
  type ChatViewMode,
} from "@/components/ChatUI/types";
import { STARTER_QUESTIONS, type StarterQuestion } from "@/lib/help/registry";
import type { Exchange } from "@/lib/assistant/use-assistant-chat";
import type { Attachment } from "@/lib/help/attachments";
import type { ActionPlan } from "@/lib/help/run-action";
import { cn } from "@/lib/utils";

const CHIP_ICONS: Record<StarterQuestion["icon"], LucideIcon> = {
  board: LayoutGrid,
  team: UserPlus,
  shop: Store,
  workload: Activity,
};

const MAX_BOX_HEIGHT = 120;
const MODE_LOADER_MS = 700;

function formatStamp(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function grow(box: HTMLTextAreaElement | null) {
  if (!box) return;
  box.style.height = "auto";
  box.style.height = `${Math.min(box.scrollHeight, MAX_BOX_HEIGHT)}px`;
}

function useMinWidth(px: number): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(`(min-width: ${px}px)`);
    const apply = () => setMatches(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [px]);
  return matches;
}

interface AssistantChatPanelProps {
  id: string;
  open: boolean;
  mobile: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onDeleteChat: () => void;
  loading: boolean;
  loadError: boolean;
  onRetry: () => void;
  query: string;
  setQuery: (v: string) => void;
  files: Attachment[];
  setFiles: React.Dispatch<React.SetStateAction<Attachment[]>>;
  fileProblem: string | null;
  setFileProblem: (v: string | null) => void;
  exchanges: Exchange[];
  ask: (q: string) => void;
  confirm: (id: string, plan: ActionPlan) => void;
  cancel: (id: string) => void;
  viewMode: ChatViewMode;
  onViewModeChange: (mode: ChatViewMode) => void;
  threads: AssistantThread[];
  activeThreadId: string | null;
  onSelectThread: (id: string) => void;
  /** Set while a different chat is loading. */
  switchingLabel: string | null;
}

export default function AssistantChatPanel({
  id,
  open,
  mobile,
  onClose,
  onNewChat,
  onDeleteChat,
  loading,
  loadError,
  onRetry,
  query,
  setQuery,
  files,
  setFiles,
  fileProblem,
  setFileProblem,
  exchanges,
  ask,
  confirm,
  cancel,
  viewMode,
  onViewModeChange,
  threads,
  activeThreadId,
  onSelectThread,
  switchingLabel,
}: AssistantChatPanelProps) {
  const inputId = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const modeTimer = useRef<number | null>(null);
  const tabletUp = useMinWidth(768);
  const desktopUp = useMinWidth(1280);
  const [modeLabel, setModeLabel] = useState<string | null>(null);
  const [bannerHidden, setBannerHidden] = useState(false);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);

  const wideShell = viewMode !== "compact";
  const inlineSidebar = wideShell && tabletUp;
  const inlineInspector = viewMode === "fullscreen" && desktopUp && inspectorOpen;
  const overlayInspector =
    viewMode === "fullscreen" && !desktopUp && inspectorOpen;

  const activeThread = threads.find((thread) => thread.id === activeThreadId) ?? null;
  const fallbackTitle = exchanges[0]?.question ?? null;
  const threadTitle =
    activeThread?.title?.trim() || fallbackTitle?.trim() || "New chat";
  const thinking = exchanges.some((exchange) => exchange.pending);
  const attachedNames = Array.from(
    new Set(exchanges.flatMap((exchange) => exchange.fileNames ?? []))
  );

  const loaderLabel = switchingLabel
    ? `Switching to ${switchingLabel}…`
    : modeLabel
      ? modeLabel
      : loading
        ? "Opening chat…"
        : null;

  // Show the banner again whenever the loader label changes.
  const [bannerLabel, setBannerLabel] = useState(loaderLabel);
  if (bannerLabel !== loaderLabel) {
    setBannerLabel(loaderLabel);
    setBannerHidden(false);
  }

  useEffect(() => {
    return () => {
      if (modeTimer.current) window.clearTimeout(modeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => box.current?.focus(), 50);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = transcript.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open, exchanges]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (threadsOpen) {
          setThreadsOpen(false);
          return;
        }
        if (overlayInspector) {
          setInspectorOpen(false);
          return;
        }
        onClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, threadsOpen, overlayInspector]);

  useEffect(() => {
    if (!open || !panelRef.current) return;
    const root = panelRef.current;
    function onTab(e: KeyboardEvent) {
      if (e.key !== "Tab") return;
      const focusable = root.querySelectorAll<HTMLElement>(
        'button, [href], textarea, input, select, [tabindex]:not([tabindex="-1"])'
      );
      const list = Array.from(focusable).filter(
        (n) => !n.hasAttribute("disabled") && n.offsetParent !== null
      );
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    root.addEventListener("keydown", onTab);
    return () => root.removeEventListener("keydown", onTab);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!mobile && viewMode === "compact") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, mobile, viewMode]);

  function changeMode(next: ChatViewMode) {
    if (next === viewMode) return;
    onViewModeChange(next);
    setThreadsOpen(false);
    setModeLabel(`Switching view to ${CHAT_VIEW_LABEL[next]}…`);
    setBannerHidden(false);
    if (modeTimer.current) window.clearTimeout(modeTimer.current);
    modeTimer.current = window.setTimeout(() => setModeLabel(null), MODE_LOADER_MS);
  }

  function selectThread(threadId: string) {
    setThreadsOpen(false);
    onSelectThread(threadId);
  }

  if (!open) return null;

  const showBackdrop = viewMode === "expanded" || (viewMode === "compact" && mobile);
  const showBanner = !!loaderLabel && !bannerHidden && viewMode === "compact";
  const showPill = !!loaderLabel && !bannerHidden && viewMode !== "compact";

  return (
    <>
      {showBackdrop && (
        <button
          type="button"
          aria-label="Close ask panel"
          className="fixed inset-0 z-[60] bg-[#030712]/75 backdrop-blur-sm"
          onClick={onClose}
        />
      )}
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label="Ask TaskPilot"
        data-chat-view={viewMode}
        className={cn(
          "nocturne-chat dark fixed z-[60] flex flex-col overflow-hidden border border-white/10 bg-[#0F192E]/95 text-slate-200 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.75)] backdrop-blur-xl",
          "motion-safe:transition-all motion-safe:duration-300 motion-safe:ease-out",
          chatFrameClass(viewMode, mobile)
        )}
      >
        <div
          aria-hidden
          className="h-[2px] w-full shrink-0 bg-gradient-to-r from-emerald-500 via-indigo-500 to-cyan-400"
        />

        <header className="flex shrink-0 items-center gap-1 border-b border-white/10 bg-[#0B1324]/90 px-2 py-2.5 sm:gap-2 sm:px-3">
          <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-500/30 bg-indigo-500/15 text-indigo-300">
            <Sparkles className="h-4 w-4" aria-hidden />
            <span className="absolute -right-0.5 -top-0.5 flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate text-sm font-semibold tracking-tight text-white">
                Ask TaskPilot
              </h2>
              {viewMode !== "compact" && (
                <span className="hidden rounded border border-indigo-500/30 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-indigo-300 sm:inline">
                  {CHAT_VIEW_LABEL[viewMode]}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-slate-400">
              {thinking ? "Thinking…" : viewMode === "compact" ? threadTitle : "Help, or say what to do"}
            </p>
          </div>

          {wideShell && !tabletUp && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-slate-300"
              aria-label="Show chats"
              aria-expanded={threadsOpen}
              onClick={() => setThreadsOpen((openDrawer) => !openDrawer)}
            >
              <PanelLeft className="h-4 w-4" />
            </Button>
          )}

          <ModeSwitcher
            mode={viewMode}
            onChange={changeMode}
            labeled={wideShell && !mobile}
          />

          {viewMode === "fullscreen" && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-slate-300"
              aria-label={inspectorOpen ? "Hide inspector" : "Show inspector"}
              aria-pressed={inspectorOpen}
              onClick={() => setInspectorOpen((openRail) => !openRail)}
            >
              <PanelRight className="h-4 w-4" />
            </Button>
          )}

          {viewMode === "compact" && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-slate-300"
              aria-label="New chat"
              onClick={onNewChat}
            >
              <Plus className="h-4 w-4" />
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 text-slate-300"
            aria-label="Delete conversation"
            onClick={onDeleteChat}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 text-slate-300 hover:text-rose-300"
            aria-label="Close"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </header>

        {showBanner && loaderLabel && (
          <Loader
            label={loaderLabel}
            onDismiss={loading ? undefined : () => setBannerHidden(true)}
          />
        )}

        <div className="relative flex min-h-0 flex-1">
          {inlineSidebar && (
            <ThreadSidebar
              threads={threads}
              activeId={activeThreadId}
              activeFallbackTitle={fallbackTitle}
              onSelect={selectThread}
              onNewChat={onNewChat}
              onAsk={ask}
            />
          )}

          {threadsOpen && !inlineSidebar && wideShell && (
            <div className="absolute inset-0 z-20 flex">
              <ThreadSidebar
                threads={threads}
                activeId={activeThreadId}
                activeFallbackTitle={fallbackTitle}
                onSelect={selectThread}
                onNewChat={() => {
                  setThreadsOpen(false);
                  onNewChat();
                }}
                onAsk={(question) => {
                  setThreadsOpen(false);
                  ask(question);
                }}
                className="max-w-[85%] shadow-2xl"
              />
              <button
                type="button"
                aria-label="Hide chats"
                className="min-w-0 flex-1 bg-black/40"
                onClick={() => setThreadsOpen(false)}
              />
            </div>
          )}

          <section className="relative flex min-w-0 flex-1 flex-col bg-[#0d1527]/80">
            {showPill && loaderLabel && <Loader variant="pill" label={loaderLabel} />}

            {wideShell && (
              <div className="flex h-11 shrink-0 items-center border-b border-white/10 px-4">
                <h3 className="truncate text-xs font-semibold text-slate-100">
                  {threadTitle}
                </h3>
                <span className="ml-2 hidden text-[11px] text-slate-500 sm:inline">
                  {thinking ? "Thinking…" : "Ready"}
                </span>
              </div>
            )}

            <div
              ref={transcript}
              aria-live="polite"
              aria-busy={loading || undefined}
              className="chat-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-3.5 py-3 sm:px-5"
            >
              {loading && <Loader variant="skeleton" label="Loading chat" />}

              {loadError && !loading && (
                <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm">
                  <p>Couldn’t load this chat.</p>
                  <Button type="button" size="sm" className="mt-2" onClick={onRetry}>
                    Retry
                  </Button>
                </div>
              )}

              {!loading && !loadError && exchanges.length === 0 && (
                <div>
                  <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                    Try asking
                  </h3>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {STARTER_QUESTIONS.map((starter) => {
                      const Icon = CHIP_ICONS[starter.icon];
                      return (
                        <button
                          key={starter.question}
                          type="button"
                          onClick={() => ask(starter.question)}
                          className="flex min-h-11 flex-col items-start gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-left transition-colors hover:border-indigo-400/40 hover:bg-white/[0.06]"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-indigo-300" aria-hidden />
                          <span className="text-sm font-medium leading-snug text-slate-100">
                            {starter.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {viewMode === "compact" && <CompactHowItWorks />}
                </div>
              )}

              {!loading &&
                exchanges.map((exchange) => (
                  <div key={exchange.id} className="space-y-2">
                    <div className="flex flex-col items-end gap-1">
                      <p className="max-w-[88%] rounded-2xl rounded-tr-sm bg-gradient-to-br from-[#4f46e5] to-[#4338ca] px-3.5 py-2 text-sm text-white shadow-md">
                        {exchange.question}
                      </p>
                      {exchange.fileNames && (
                        <p className="flex max-w-[88%] items-center gap-1.5 pr-1 text-xs text-slate-400">
                          <FileText className="h-3 w-3 shrink-0" aria-hidden />
                          <span className="truncate">{exchange.fileNames.join(", ")}</span>
                        </p>
                      )}
                    </div>

                    {exchange.pending ? (
                      <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#0b1220] px-3 py-1.5 text-sm text-slate-400">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-400 motion-reduce:animate-none" />
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-400 motion-reduce:animate-none [animation-delay:120ms]" />
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-400 motion-reduce:animate-none [animation-delay:240ms]" />
                        Thinking…
                      </p>
                    ) : exchange.plan ? (
                      <PlanCard
                        plan={exchange.plan}
                        running={!!exchange.running || !!exchange.saving || !exchange.messageId}
                        busyLabel={
                          !exchange.messageId || exchange.saving ? "Saving…" : "Working…"
                        }
                        onConfirm={() => {
                          if (!exchange.messageId || exchange.saving) return;
                          confirm(exchange.id, exchange.plan!);
                        }}
                        onCancel={() => cancel(exchange.id)}
                      />
                    ) : exchange.result ? (
                      <ResultCard result={exchange.result} />
                    ) : exchange.can ? (
                      <CapabilityAnswer answer={exchange.can} />
                    ) : exchange.data ? (
                      <DataAnswerCard data={exchange.data} />
                    ) : exchange.unread && !exchange.answer ? (
                      <UnreadFiles names={exchange.fileNames ?? []} />
                    ) : exchange.answer ? (
                      <ProseAnswer answer={exchange.answer} topics={exchange.topics} />
                    ) : exchange.topics.length > 0 ? (
                      exchange.topics.map((topic) => (
                        <TopicAnswer key={topic.id} topic={topic} />
                      ))
                    ) : (
                      <NoAnswer />
                    )}
                    {exchange.plan && (!exchange.messageId || exchange.saving) && (
                      <p className="text-xs text-muted-foreground">Saving your chat…</p>
                    )}
                  </div>
                ))}
            </div>

            {viewMode === "compact" && exchanges.length > 0 && !loading && (
              <div className="chat-scroll flex shrink-0 gap-1.5 overflow-x-auto border-t border-white/5 px-3.5 py-1.5">
                {STARTER_QUESTIONS.map((starter) => (
                  <button
                    key={starter.question}
                    type="button"
                    onClick={() => ask(starter.question)}
                    className="shrink-0 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-indigo-400/40 hover:text-indigo-100"
                  >
                    {starter.label}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(query);
              }}
              className="shrink-0 border-t border-white/10 bg-[#0B1324]/95 px-3 pb-3 pt-2"
            >
              <AttachmentChips
                attachments={files}
                onRemove={(fid) =>
                  setFiles((current) => current.filter((f) => f.id !== fid))
                }
              />
              <label htmlFor={inputId} className="sr-only">
                Ask a question about TaskPilot
              </label>
              <div className="rounded-xl border border-white/10 bg-[#070e1d]/80 p-2 transition focus-within:border-indigo-400/80 focus-within:ring-1 focus-within:ring-indigo-500/50">
                <textarea
                  id={inputId}
                  ref={box}
                  value={query}
                  rows={viewMode === "compact" ? 1 : 2}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    grow(e.target);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      ask(query);
                    }
                  }}
                  placeholder={
                    viewMode === "compact"
                      ? "Ask TaskPilot…"
                      : "Ask TaskPilot — Enter to send, Shift+Enter for a new line"
                  }
                  autoComplete="off"
                  maxLength={500}
                  className="max-h-[120px] min-h-[36px] w-full resize-none overflow-y-auto border-0 bg-transparent text-sm leading-relaxed text-slate-100 outline-none placeholder:text-slate-500"
                />
                {fileProblem && (
                  <p role="status" className="px-1 text-xs text-destructive">
                    {fileProblem}
                  </p>
                )}
                <div className="mt-1 flex items-center gap-2 border-t border-white/5 pt-1.5">
                  <AttachButton
                    attachments={files}
                    onAdd={(added) => {
                      setFiles((current) => [...current, ...added]);
                      setFileProblem(null);
                    }}
                    onProblem={setFileProblem}
                  />
                  {viewMode !== "compact" && (
                    <p className="hidden font-mono text-[10px] text-slate-500 sm:block">
                      Enter sends
                    </p>
                  )}
                  <div className="flex-1" />
                  <Button
                    type="submit"
                    size="sm"
                    className={cn(
                      "h-8 shrink-0 gap-1.5 rounded-lg bg-[#4f46e5] px-3 text-xs font-semibold text-white hover:bg-[#6366f1]",
                      viewMode === "compact" && "w-8 px-0"
                    )}
                    disabled={!query.trim()}
                    aria-label="Send"
                  >
                    {viewMode !== "compact" && "Send"}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                </div>
              </div>
            </form>
          </section>

          {inlineInspector && (
            <ThreadInspector
              title={threadTitle}
              updatedAt={formatStamp(activeThread?.updatedAt)}
              exchangeCount={exchanges.length}
              files={attachedNames}
              onClose={() => setInspectorOpen(false)}
            />
          )}

          {overlayInspector && (
            <div className="absolute inset-0 z-20 flex justify-end">
              <button
                type="button"
                aria-label="Hide inspector"
                className="min-w-0 flex-1 bg-black/40"
                onClick={() => setInspectorOpen(false)}
              />
              <ThreadInspector
                title={threadTitle}
                updatedAt={formatStamp(activeThread?.updatedAt)}
                exchangeCount={exchanges.length}
                files={attachedNames}
                onClose={() => setInspectorOpen(false)}
                className="flex h-full w-[min(20rem,85%)] shrink-0 flex-col border-l border-white/10 bg-[#0c1322] shadow-2xl"
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
