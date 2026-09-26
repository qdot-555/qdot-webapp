"use client";

import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { STARTER_QUESTIONS } from "@/lib/help/registry";
import type { AssistantThread } from "@/components/ChatUI/types";

interface ThreadSidebarProps {
  threads: AssistantThread[];
  activeId: string | null;
  activeFallbackTitle?: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onAsk: (question: string) => void;
  className?: string;
}

export default function ThreadSidebar({
  threads,
  activeId,
  activeFallbackTitle,
  onSelect,
  onNewChat,
  onAsk,
  className,
}: ThreadSidebarProps) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();

  const visible = useMemo(() => {
    if (!needle) return threads;
    return threads.filter((thread) =>
      threadTitle(thread, activeId, activeFallbackTitle)
        .toLowerCase()
        .includes(needle)
    );
  }, [threads, needle, activeId, activeFallbackTitle]);

  return (
    <aside
      className={cn(
        "flex w-72 shrink-0 flex-col border-r border-white/10 bg-[#070e1d]/80 sm:w-80",
        className
      )}
    >
      <div className="border-b border-white/10 p-3">
        <button
          type="button"
          onClick={onNewChat}
          className="flex w-full items-center justify-between rounded-lg bg-[#4f46e5] px-3 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-950/40 transition hover:bg-[#6366f1] active:scale-[0.99]"
        >
          <span className="flex items-center gap-2">
            <Plus className="h-4 w-4" aria-hidden />
            New chat
          </span>
        </button>
      </div>

      <div className="border-b border-white/10 p-3">
        <label className="relative block">
          <span className="sr-only">Search chats</span>
          <Search
            className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500"
            aria-hidden
          />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search chats…"
            className="w-full rounded-lg border border-white/10 bg-[#141c2c] py-1.5 pl-8 pr-3 text-xs text-slate-200 outline-none placeholder:text-slate-500 focus:border-[#6366f1]/70 focus:ring-1 focus:ring-[#6366f1]/40"
          />
        </label>
        <p className="mt-2 text-[11px] font-medium text-slate-400">
          All ({threads.length})
        </p>
      </div>

      <div className="chat-scroll min-h-0 flex-1 overflow-y-auto py-1">
        {visible.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-slate-500">
            {threads.length === 0 ? "No chats yet." : "No chats match that search."}
          </p>
        ) : (
          visible.map((thread) => {
            const active = thread.id === activeId;
            const title = threadTitle(thread, activeId, activeFallbackTitle);
            return (
              <button
                key={thread.id}
                type="button"
                onClick={() => onSelect(thread.id)}
                className={cn(
                  "block w-full border-l-2 px-3.5 py-3 text-left transition",
                  active
                    ? "border-[#6366f1] bg-[#182236]"
                    : "border-transparent hover:bg-white/[0.04]"
                )}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-slate-100">
                    {title}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-slate-500">
                    {formatThreadTime(thread.updatedAt)}
                  </span>
                </span>
                <span className="mt-1 block truncate text-[11px] text-slate-400">
                  Ask TaskPilot
                </span>
              </button>
            );
          })
        )}
      </div>

      <div className="border-t border-white/10 bg-[#070e1d] p-3">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Quick commands
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {STARTER_QUESTIONS.map((starter) => (
            <button
              key={starter.question}
              type="button"
              onClick={() => onAsk(starter.question)}
              className="truncate rounded-md border border-white/10 bg-white/[0.04] px-2 py-1.5 text-left text-[11px] text-slate-300 transition hover:bg-white/[0.08]"
            >
              {starter.label}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}

function threadTitle(
  thread: AssistantThread,
  activeId: string | null,
  activeFallbackTitle?: string | null
): string {
  if (thread.title?.trim()) return thread.title.trim();
  if (thread.id === activeId && activeFallbackTitle?.trim()) {
    return activeFallbackTitle.trim();
  }
  return "New chat";
}

function formatThreadTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}
