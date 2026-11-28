"use client";

/**
 * New chat, History and Share — the three things to do with a chat as a whole.
 * Shown above the conversation on the dashboard, and as icons in the Ask
 * panel's header (`compact`), so both decide the same way when each one shows.
 */

import { History, MessageSquarePlus, Share2, SquarePen, type LucideIcon } from "lucide-react";
import { newChat, useHelpAssistant } from "@/lib/help/use-help-assistant";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type ChatView = "chat" | "history" | "share";

/**
 * Which of chat, History and Share a host shows. A new question brings the
 * chat back, since its answer is what is wanted next; and Share closes once
 * there is nothing left to share (New chat, a workspace switch).
 */
export function useChatView(exchanges: readonly { id: string }[]): [ChatView, (view: ChatView) => void] {
  const [view, setView] = useState<ChatView>("chat");
  const newest = exchanges[0]?.id;
  const [seen, setSeen] = useState(newest);
  if (seen !== newest) {
    setSeen(newest);
    if (newest && view !== "chat") setView("chat");
  }
  if (view === "share" && exchanges.length === 0) setView("chat");
  return [view, setView];
}

const PILL =
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-pressed:bg-primary/10 aria-pressed:text-foreground";

/** The Ask panel's round header buttons. */
export const ICON_BUTTON =
  "flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground aria-pressed:bg-primary/10 aria-pressed:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function ChatActions({
  view,
  onView,
  compact = false,
  className,
}: {
  view: ChatView;
  onView: (view: ChatView) => void;
  /** Icons only, for the Ask panel's header. */
  compact?: boolean;
  className?: string;
}) {
  const { exchanges } = useHelpAssistant();
  const settled = exchanges.some((exchange) => !exchange.pending);

  const action = (label: string, title: string, Icon: LucideIcon, onClick: () => void, pressed?: boolean) => (
    <button
      type="button"
      className={compact ? ICON_BUTTON : PILL}
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={compact ? label : undefined}
      title={title}
    >
      <Icon className={compact ? "h-4 w-4" : "h-3.5 w-3.5"} aria-hidden />
      {!compact && label}
    </button>
  );

  return (
    <div className={cn("flex items-center gap-1", className)}>
      {exchanges.length > 0 &&
        action("New chat", "Start a new chat. This one stays in History.", compact ? SquarePen : MessageSquarePlus, () => {
          newChat();
          onView("chat");
        })}
      {action("History", "Your saved chats", History, () => onView(view === "history" ? "chat" : "history"), view === "history")}
      {settled &&
        action(
          "Share",
          "Send this chat to a teammate, WhatsApp, email or a file",
          Share2,
          () => onView(view === "share" ? "chat" : "share"),
          view === "share"
        )}
    </div>
  );
}
