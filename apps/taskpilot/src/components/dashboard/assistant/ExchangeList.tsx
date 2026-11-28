"use client";

/**
 * The conversation: each question on the right in the person's colour, each
 * answer on the left beside the assistant's mark. Shown on the dashboard
 * (newest first, under the box) and in the Ask panel (newest last, above the
 * box, as a messaging app reads), because it is the same conversation.
 */

import { FileText, Sparkles } from "lucide-react";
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
import { cancelPlan, confirmPlan, type Exchange } from "@/lib/help/use-help-assistant";
import { cn } from "@/lib/utils";

/** The assistant's mark beside its answers. */
export function AssistantMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-violet-500 text-white shadow-sm",
        className
      )}
    >
      <Sparkles className="h-3.5 w-3.5" />
    </span>
  );
}

/** Three dots, as a messaging app shows someone typing. Says "Thinking…" to a screen reader. */
function Typing() {
  return (
    <span className="inline-flex items-center gap-2 rounded-2xl rounded-tl-md bg-muted/70 px-3.5 py-2.5 text-sm text-muted-foreground">
      <span className="flex gap-1" aria-hidden>
        <span className="ask-typing-dot h-1.5 w-1.5 rounded-full bg-current" />
        <span className="ask-typing-dot h-1.5 w-1.5 rounded-full bg-current" />
        <span className="ask-typing-dot h-1.5 w-1.5 rounded-full bg-current" />
      </span>
      <span className="text-xs">Thinking…</span>
    </span>
  );
}

function Answer({ exchange }: { exchange: Exchange }) {
  if (exchange.pending) return <Typing />;
  if (exchange.plan) {
    return (
      <div>
        <PlanCard
          plan={exchange.plan}
          running={!!exchange.running}
          onConfirm={() => confirmPlan(exchange.id, exchange.plan!)}
          onCancel={() => cancelPlan(exchange.id)}
        />
        {exchange.notice && (
          <p role="status" className="mt-2 text-xs text-amber-700 dark:text-amber-400">
            {exchange.notice}
          </p>
        )}
      </div>
    );
  }
  if (exchange.result) return <ResultCard result={exchange.result} />;
  if (exchange.can) return <CapabilityAnswer answer={exchange.can} />;
  if (exchange.data) return <DataAnswerCard data={exchange.data} />;
  if (exchange.unread && !exchange.answer) return <UnreadFiles names={exchange.fileNames ?? []} />;
  if (exchange.answer) return <ProseAnswer answer={exchange.answer} topics={exchange.topics} />;
  if (exchange.topics.length > 0) {
    return (
      <div className="space-y-2">
        {exchange.topics.map((topic) => (
          <TopicAnswer key={topic.id} topic={topic} />
        ))}
      </div>
    );
  }
  return <NoAnswer />;
}

export function ExchangeList({
  exchanges,
  newestLast = false,
  className,
}: {
  /** Newest first, as the store holds them. */
  exchanges: Exchange[];
  /** Oldest at the top, as a messaging app reads. */
  newestLast?: boolean;
  className?: string;
}) {
  const shown = newestLast ? [...exchanges].reverse() : exchanges;
  return (
    // Announced, so a screen reader hears the answer without hunting for it.
    <div aria-live="polite" className={cn("space-y-5", className)}>
      {shown.map((exchange) => (
        <div key={exchange.id} className="space-y-2.5">
          {/* The question sits to the right, the way the side of a chat says
              whose words these are without a label spelling it out. */}
          <div className="flex flex-col items-end gap-1">
            <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-tr-md bg-primary px-3.5 py-2 text-sm text-primary-foreground shadow-sm">
              {exchange.question}
            </p>
            {/* The files that went with it, named so it is clear what was
                read — and only named, because nothing was kept. */}
            {exchange.fileNames && (
              <p className="flex max-w-[85%] items-center gap-1.5 pr-1 text-xs text-muted-foreground">
                <FileText className="h-3 w-3 shrink-0" aria-hidden />
                <span className="truncate">{exchange.fileNames.join(", ")}</span>
              </p>
            )}
          </div>

          <div className="flex items-start gap-2.5">
            <AssistantMark className="mt-0.5" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Answer exchange={exchange} />
              {/* Said quietly, under the answer it is about: it is still on
                  screen, it just will not be in History. */}
              {exchange.unsaved && !exchange.pending && (
                <p className="text-xs text-muted-foreground">
                  {exchange.unsaved === "full"
                    ? "Not saved: History is full. Delete a few old chats there to save new ones."
                    : exchange.unsaved === "workspace"
                      ? "Not saved: this chat belongs to a different workspace than the one now open."
                      : exchange.unsaved === "no-workspace"
                        ? "Not saved: no workspace is open. Choose one to keep your chats."
                        : "Not saved to History."}
                </p>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
