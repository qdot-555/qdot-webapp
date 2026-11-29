"use client";

/**
 * The person's saved chats: open one to carry on, or delete it.
 *
 * Grouped by when they were last used — Today, Yesterday, This week, Older —
 * and searchable by title, because a list of a few dozen first questions is
 * read by when as much as by what. Deleting asks once, on the row itself: a
 * chat is the person's own record, and a bin icon next to the row they meant
 * to open is an easy slip.
 */

import { useEffect, useMemo, useState } from "react";
import { History, MessageSquare, Plus, Search, Trash2 } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import {
  deleteChat,
  loadChats,
  newChat,
  openChat,
  useHelpAssistant,
  type ChatSummary,
} from "@/lib/help/use-help-assistant";
import { cn } from "@/lib/utils";

const DAY = 86_400_000;

/** Whole days between two dates, by the calendar rather than by 24-hour spans. */
function daysAgo(iso: string, now: Date): number {
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return Math.round((start(now) - start(new Date(iso))) / DAY);
}

/** "4:05 pm", "Mon", "12 Nov" — when it was last used, briefly. */
function when(iso: string, now: Date): string {
  const date = new Date(iso);
  const days = daysAgo(iso, now);
  if (days <= 0) return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: "short" });
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

function group(days: number): string {
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return "This week";
  return "Older";
}

export function ChatHistory({ onDone, className }: { onDone: () => void; className?: string }) {
  const { chats, chatId, loading, listing, problem } = useHelpAssistant();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // Read once per opening, so "Today" does not shift under the person mid-read.
  const [now] = useState(() => new Date());

  // Fresh each time History is opened: a chat may have been added in another tab.
  useEffect(() => {
    void loadChats();
  }, []);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found = (chats ?? []).filter((chat) => !q || (chat.title ?? "").toLowerCase().includes(q));
    const out: { label: string; chats: ChatSummary[] }[] = [];
    for (const chat of found) {
      const label = group(daysAgo(chat.updatedAt, now));
      const last = out.at(-1);
      if (last?.label === label) last.chats.push(chat);
      else out.push({ label, chats: [chat] });
    }
    return out;
  }, [chats, query, now]);

  return (
    <div className={cn("space-y-4", className)}>
      <Button
        type="button"
        className="h-10 w-full justify-center gap-2 rounded-xl text-sm font-semibold"
        onClick={() => {
          newChat();
          onDone();
        }}
      >
        <Plus className="h-4 w-4" aria-hidden />
        New chat
      </Button>

      {problem && (
        <p role="status" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {problem}
        </p>
      )}

      {chats === null && listing ? (
        <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <LoadingSpinner size="sm" /> Loading your chats…
        </p>
      ) : chats === null ? (
        // Not loaded and not loading — it failed, or was dropped for a switch:
        // never a blank panel.
        <div className="flex justify-center py-8">
          <Button type="button" variant="outline" size="sm" onClick={() => void loadChats()}>
            Load your chats
          </Button>
        </div>
      ) : chats && chats.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <History className="h-5 w-5" aria-hidden />
          </span>
          <p className="text-sm font-medium">No saved chats yet</p>
          <p className="max-w-[16rem] text-xs text-muted-foreground">
            Every chat is kept here as you go, so you can pick it up again later.
          </p>
        </div>
      ) : (
        <>
          {(chats?.length ?? 0) > 5 && (
            <label className="flex items-center gap-2 rounded-xl border border-border/70 bg-card px-3 py-2 focus-within:border-primary/50">
              <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
              <span className="sr-only">Search your chats</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search your chats"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
          )}
          {groups.length === 0 && query && (
            <p className="py-4 text-center text-sm text-muted-foreground">No chat matches “{query.trim()}”.</p>
          )}
          <ul className="space-y-4" aria-label="Saved chats">
            {groups.map(({ label, chats: inGroup }) => (
              <li key={label}>
                <h4 className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {label}
                </h4>
                <ul className="space-y-0.5">
                  {inGroup.map((chat) => {
                    const open = chat.id === chatId;
                    const title = chat.title?.trim() || "Untitled chat";
                    return (
                      <li key={chat.id} className="group flex items-center gap-1">
                        {deleting === chat.id ? (
                          <div className="flex flex-1 items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
                            <span className="min-w-0 flex-1 truncate">Delete “{title}”?</span>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              className="h-7 rounded-lg px-2.5 text-xs"
                              onClick={() => {
                                setDeleting(null);
                                void deleteChat(chat.id);
                              }}
                            >
                              Delete
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 rounded-lg px-2.5 text-xs"
                              onClick={() => setDeleting(null)}
                            >
                              Keep
                            </Button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={loading}
                              aria-current={open ? "true" : undefined}
                              onClick={async () => {
                                if (await openChat(chat.id)) onDone();
                              }}
                              className={cn(
                                "flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-accent disabled:opacity-60",
                                open && "bg-primary/10 ring-1 ring-primary/25"
                              )}
                            >
                              <span
                                className={cn(
                                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                                  open ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                                )}
                              >
                                <MessageSquare className="h-4 w-4" aria-hidden />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium">{title}</span>
                                <span className="block text-xs text-muted-foreground">
                                  {open ? "Open now" : when(chat.updatedAt, now)}
                                </span>
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleting(chat.id)}
                              aria-label={`Delete ${title}`}
                              title="Delete this chat"
                              className="rounded-lg p-2 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-60"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden />
                            </button>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
