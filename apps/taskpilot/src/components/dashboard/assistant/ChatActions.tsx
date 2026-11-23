"use client";

/**
 * New chat, History and Share — the three things to do with a chat as a whole.
 * Shown above the conversation on the dashboard and in the Ask panel's header.
 */

import { History, MessageSquarePlus, Share2 } from "lucide-react";
import { newChat, useHelpAssistant } from "@/lib/help/use-help-assistant";
import { cn } from "@/lib/utils";

export type ChatView = "chat" | "history" | "share";

export function ChatActions({
  view,
  onView,
  className,
}: {
  view: ChatView;
  onView: (view: ChatView) => void;
  className?: string;
}) {
  const { exchanges } = useHelpAssistant();
  const settled = exchanges.some((exchange) => !exchange.pending);
  const item =
    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-pressed:bg-primary/10 aria-pressed:text-foreground";

  return (
    <div className={cn("flex items-center gap-1", className)}>
      {exchanges.length > 0 && (
        <button
          type="button"
          className={item}
          onClick={() => {
            newChat();
            onView("chat");
          }}
          title="Start a new chat. This one stays in History."
        >
          <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden />
          New chat
        </button>
      )}
      <button
        type="button"
        className={item}
        aria-pressed={view === "history"}
        onClick={() => onView(view === "history" ? "chat" : "history")}
      >
        <History className="h-3.5 w-3.5" aria-hidden />
        History
      </button>
      {settled && (
        <button
          type="button"
          className={item}
          aria-pressed={view === "share"}
          onClick={() => onView(view === "share" ? "chat" : "share")}
          title="Send this chat to a teammate, WhatsApp, email or a file"
        >
          <Share2 className="h-3.5 w-3.5" aria-hidden />
          Share
        </button>
      )}
    </div>
  );
}
