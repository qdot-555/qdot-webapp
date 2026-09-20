"use client";

import { useEffect, useId, useRef } from "react";
import {
  Activity,
  ArrowRight,
  FileText,
  LayoutGrid,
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

function grow(box: HTMLTextAreaElement | null) {
  if (!box) return;
  box.style.height = "auto";
  box.style.height = `${Math.min(box.scrollHeight, MAX_BOX_HEIGHT)}px`;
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
}: AssistantChatPanelProps) {
  const inputId = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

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
        onClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Focus trap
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
    if (!open || !mobile) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, mobile]);

  if (!open) return null;

  return (
    <>
      {mobile && (
        <button
          type="button"
          aria-label="Close ask panel"
          className="fixed inset-0 z-[60] bg-black/40"
          onClick={onClose}
        />
      )}
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label="Ask TaskPilot"
        className={cn(
          "fixed z-[60] flex flex-col overflow-hidden border border-border/70 bg-card/95 shadow-[var(--elevation-3)] backdrop-blur-md",
          "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-200",
          "motion-reduce:animate-none",
          mobile
            ? "inset-x-0 bottom-0 h-[85dvh] max-h-[85dvh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]"
            : "bottom-24 right-5 h-[min(640px,calc(100dvh-2rem))] w-[min(400px,calc(100vw-1.5rem))] rounded-2xl"
        )}
      >
        <header className="flex shrink-0 items-start gap-2 border-b border-border/60 px-4 py-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-[family-name:var(--font-display)] text-base font-semibold tracking-tight">
              Ask TaskPilot
            </h2>
            <p className="text-xs text-muted-foreground">
              Help, or say what to do
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 shrink-0 text-xs"
            onClick={onNewChat}
          >
            New chat
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            aria-label="Delete conversation"
            onClick={onDeleteChat}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            aria-label="Close"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </header>

        <div
          ref={transcript}
          aria-live="polite"
          className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3"
        >
          {loading && (
            <div className="space-y-3" aria-busy="true">
              <div className="h-10 w-3/4 animate-pulse rounded-2xl bg-muted/60 motion-reduce:animate-none" />
              <div className="h-24 w-full animate-pulse rounded-2xl bg-muted/40 motion-reduce:animate-none" />
            </div>
          )}

          {loadError && !loading && (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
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
                      className="flex min-h-11 flex-col items-start gap-1.5 rounded-2xl border border-border/60 bg-card/60 p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                      <span className="text-sm font-medium leading-snug">
                        {starter.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              <CompactHowItWorks />
            </div>
          )}

          {exchanges.map((exchange) => (
            <div key={exchange.id} className="space-y-2">
              <div className="flex flex-col items-end gap-1">
                <p className="max-w-[85%] rounded-2xl bg-primary/10 px-3.5 py-2 text-sm text-foreground">
                  {exchange.question}
                </p>
                {exchange.fileNames && (
                  <p className="flex max-w-[85%] items-center gap-1.5 pr-1 text-xs text-muted-foreground">
                    <FileText className="h-3 w-3 shrink-0" aria-hidden />
                    <span className="truncate">
                      {exchange.fileNames.join(", ")}
                    </span>
                  </p>
                )}
              </div>

              {exchange.pending ? (
                <p className="flex items-center gap-2 text-left text-sm text-muted-foreground">
                  <Sparkles
                    className="h-3.5 w-3.5 animate-pulse text-primary motion-reduce:animate-none"
                    aria-hidden
                  />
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

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(query);
          }}
          className="shrink-0 border-t border-border/60 px-3 pb-3 pt-2"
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
          <textarea
            id={inputId}
            ref={box}
            value={query}
            rows={2}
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
            placeholder="Create a board called Site Work — or ask how something works"
            autoComplete="off"
            maxLength={500}
            className="max-h-[120px] min-h-[52px] w-full resize-none overflow-y-auto border-0 bg-transparent text-sm leading-relaxed outline-none placeholder:text-muted-foreground/70"
          />
          {fileProblem && (
            <p role="status" className="px-1 text-xs text-destructive">
              {fileProblem}
            </p>
          )}
          <div className="mt-1 flex items-center gap-2">
            <AttachButton
              attachments={files}
              onAdd={(added) => {
                setFiles((current) => [...current, ...added]);
                setFileProblem(null);
              }}
              onProblem={setFileProblem}
            />
            <div className="flex-1" />
            <Button
              type="submit"
              size="sm"
              className="h-9 shrink-0 gap-1.5 rounded-xl px-4 text-sm font-semibold"
              disabled={!query.trim()}
            >
              Ask
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
        </form>
      </div>
    </>
  );
}
