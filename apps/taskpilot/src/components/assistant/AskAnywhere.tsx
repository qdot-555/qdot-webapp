"use client";

/**
 * The dashboard's ask box, on every other signed-in page.
 *
 * An Ask button sits above the Messages button; it opens a panel with the same
 * assistant — typing, the microphone, attachments, answers and Confirm cards —
 * and the same conversation as the dashboard (`use-help-assistant.ts`). So
 * "create invoice for …" works from Billing, "who owes me money?" from a board,
 * and a question asked on one page is still there on the next.
 *
 * The panel reads like a messaging app: the conversation runs top to bottom
 * with the newest answer in view, and the box stays at the bottom. History and
 * Share take the panel's place and come back to the chat.
 *
 * Not on the dashboard itself, where the box is already on the page. The panel
 * is not modal: the page stays usable beside it, because the answer is often a
 * link to follow or a figure to compare with what is on screen. It closes on
 * navigation, Escape or its close button, and the conversation stays.
 */

import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Columns3,
  FileText,
  HelpCircle,
  History,
  IndianRupee,
  LayoutGrid,
  Mail,
  Package,
  Share2,
  Sparkles,
  SquarePen,
  Store,
  TrendingUp,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { AskComposer, type AskComposerHandle } from "@/components/dashboard/assistant/AskComposer";
import { AssistantMark, ExchangeList } from "@/components/dashboard/assistant/ExchangeList";
import { ChatHistory } from "@/components/dashboard/assistant/ChatHistory";
import { ShareChat } from "@/components/dashboard/assistant/ShareChat";
import { useAssistantChromeHidden, useMessagesHubOpen } from "@/lib/assistant/use-chrome-hidden";
import { askAssistant, bindAssistantUser, isMine, newChat, useHelpAssistant } from "@/lib/help/use-help-assistant";
import { pageName, startersFor, type StarterIcon } from "@/lib/help/page-starters";
import { cn } from "@/lib/utils";

type View = "chat" | "history" | "share";

const STARTER_ICONS: Record<StarterIcon, LucideIcon> = {
  help: HelpCircle,
  money: IndianRupee,
  chart: TrendingUp,
  invoice: FileText,
  product: Package,
  board: LayoutGrid,
  column: Columns3,
  team: UserPlus,
  mail: Mail,
  shop: Store,
  workload: Activity,
};

const HEADER_BUTTON =
  "flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/5 hover:text-foreground aria-pressed:bg-primary/10 aria-pressed:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function AskAnywhere({ userId, userName }: { userId?: string; userName?: string }) {
  const pathname = usePathname();
  const panelId = useId();
  const titleId = useId();
  const assistant = useHelpAssistant();
  // Someone else's conversation is still in memory until the effect below has
  // run; nothing of it is drawn meanwhile.
  const mine = isMine(assistant, userId);
  const exchanges = mine ? assistant.exchanges : [];
  useEffect(() => {
    if (userId) bindAssistantUser(userId);
  }, [userId]);
  // The header passes the email when there is no display name, and "Hey
  // shashi@…!" is not a greeting.
  const name = userName?.includes("@") ? undefined : userName;
  const firstName = name?.trim().split(/\s+/)[0];
  const chromeHidden = useAssistantChromeHidden();
  const messagesOpen = useMessagesHubOpen();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("chat");
  const composer = useRef<AskComposerHandle>(null);
  const button = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLDivElement>(null);

  // Closed by moving to another page; the conversation stays for next time.
  const [openedOn, setOpenedOn] = useState(pathname);
  if (openedOn !== pathname) {
    setOpenedOn(pathname);
    setOpen(false);
    setView("chat");
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      // A dialog opened from the panel (a file preview) closes first.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[data-slot="dialog-content"][data-state="open"]')) return;
      setOpen(false);
      // The Ask button is drawn again only once the panel has gone.
      requestAnimationFrame(() => button.current?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // The newest message in view, as a messaging app keeps it: on opening, on a
  // new question, and when its answer arrives.
  const latest = exchanges[0];
  const latestKey = latest ? `${latest.id}:${latest.pending}:${!!latest.plan}:${!!latest.result}` : "";
  useEffect(() => {
    if (!open || view !== "chat") return;
    const element = scroller.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: latestKey ? "smooth" : "auto" });
  }, [open, view, latestKey]);

  if (pathname === "/dashboard" || !mine) return null;

  const starters = startersFor(pathname);
  const where = pageName(pathname);
  const settled = exchanges.some((exchange) => !exchange.pending);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => button.current?.focus());
  };

  return (
    <>
      {/* Out of the way while a dialog is open or a card is being dragged, as the
          Messages button is. The panel itself stays: a file preview opened from
          it is a dialog too. */}
      {!open && !chromeHidden && !messagesOpen && (
        <button
          ref={button}
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          aria-controls={panelId}
          aria-label="Ask TaskPilot"
          title="Ask TaskPilot — questions, figures, invoices, boards"
          className={cn(
            "fixed bottom-[92px] right-5 z-40 flex h-12 items-center gap-2 rounded-full pl-2 pr-4",
            "bg-gradient-to-r from-primary to-violet-500 text-sm font-semibold text-white",
            "shadow-lg shadow-primary/30 ring-1 ring-white/20",
            "transition-all hover:-translate-y-0.5 hover:shadow-xl hover:shadow-primary/40 active:scale-95",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          )}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
            <Sparkles className="h-4 w-4" aria-hidden />
          </span>
          Ask
          {exchanges.length > 0 && (
            // A conversation is waiting: a dot says so without a number to read.
            <span className="h-2 w-2 rounded-full bg-white/90" aria-hidden />
          )}
        </button>
      )}

      {open && !messagesOpen && (
        <section
          id={panelId}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          className={cn(
            // Above the Messages button, so neither covers the other.
            "fixed bottom-[92px] left-3 right-3 top-16 z-40 flex flex-col overflow-hidden sm:left-auto sm:right-5 sm:top-auto",
            "sm:h-[min(680px,calc(100vh-170px))] sm:w-[440px]",
            "rounded-3xl border border-border/70 bg-background shadow-2xl shadow-black/15",
            "animate-in fade-in-0 slide-in-from-bottom-3 duration-200"
          )}
        >
          <header className="relative flex items-center gap-2.5 border-b border-border/60 bg-gradient-to-r from-primary/10 via-violet-500/5 to-transparent px-3.5 py-3">
            {view === "chat" ? (
              <AssistantMark className="h-9 w-9" />
            ) : (
              <button type="button" onClick={() => setView("chat")} aria-label="Back to the chat" className={HEADER_BUTTON}>
                <ArrowLeft className="h-4 w-4" aria-hidden />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="text-sm font-semibold leading-tight">
                Ask TaskPilot
              </h2>
              <p className="truncate text-xs text-muted-foreground">
                {view === "history"
                  ? "Your saved chats"
                  : view === "share"
                    ? "Share this chat"
                    : where
                      ? `Helping you on ${where}`
                      : "Your assistant, on every page"}
              </p>
            </div>
            {exchanges.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  newChat();
                  setView("chat");
                }}
                aria-label="New chat"
                title="New chat — this one stays in History"
                className={HEADER_BUTTON}
              >
                <SquarePen className="h-4 w-4" aria-hidden />
              </button>
            )}
            <button
              type="button"
              onClick={() => setView(view === "history" ? "chat" : "history")}
              aria-label="History"
              aria-pressed={view === "history"}
              title="Your saved chats"
              className={HEADER_BUTTON}
            >
              <History className="h-4 w-4" aria-hidden />
            </button>
            {settled && (
              <button
                type="button"
                onClick={() => setView(view === "share" ? "chat" : "share")}
                aria-label="Share"
                aria-pressed={view === "share"}
                title="Share — WhatsApp, email, a teammate or a file"
                className={HEADER_BUTTON}
              >
                <Share2 className="h-4 w-4" aria-hidden />
              </button>
            )}
            <button type="button" onClick={close} aria-label="Close" title="Close (Esc)" className={HEADER_BUTTON}>
              <X className="h-4 w-4" aria-hidden />
            </button>
          </header>

          {view === "history" ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
              <ChatHistory onDone={() => setView("chat")} />
            </div>
          ) : view === "share" ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
              <ShareChat me={userId} onDone={() => setView("chat")} />
            </div>
          ) : (
            <>
              <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                {exchanges.length === 0 ? (
                  <div className="flex min-h-full flex-col justify-end">
                    <div className="mb-5 flex flex-col items-center text-center">
                      <AssistantMark className="mb-3 h-12 w-12 [&_svg]:h-5 [&_svg]:w-5" />
                      <p className="text-base font-semibold">
                        {firstName ? `Hi ${firstName}, how can I help?` : "Hi, how can I help?"}
                      </p>
                      <p className="mt-1 max-w-[19rem] text-xs leading-relaxed text-muted-foreground">
                        Ask a question, get your figures, or say what to create. Tap the mic to speak in any
                        language.
                      </p>
                    </div>
                    <ul className="space-y-2" aria-label="Suggestions">
                      {starters.map((starter) => {
                        const Icon = STARTER_ICONS[starter.icon];
                        return (
                          <li key={starter.label}>
                            <button
                              type="button"
                              onClick={() =>
                                starter.draft
                                  ? composer.current?.fill(starter.text)
                                  : void askAssistant(starter.text, { name })
                              }
                              title={starter.draft ? "Puts an example in the box for you to change" : starter.text}
                              className="group flex w-full items-center gap-3 rounded-2xl border border-border/70 bg-card px-3 py-2.5 text-left transition-all hover:border-primary/40 hover:bg-primary/[0.04] hover:shadow-sm"
                            >
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                <Icon className="h-4 w-4" aria-hidden />
                              </span>
                              <span className="min-w-0 flex-1 text-sm font-medium">{starter.label}</span>
                              {starter.draft ? (
                                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                  Example
                                </span>
                              ) : (
                                <ArrowRight
                                  className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                                  aria-hidden
                                />
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <ExchangeList exchanges={exchanges} newestLast />
                )}
              </div>

              <footer className="border-t border-border/60 bg-muted/20 px-3 pb-2 pt-3">
                <AskComposer ref={composer} name={name} compact autoFocus />
                <p className="mt-1.5 text-center text-[10px] text-muted-foreground/80">
                  Enter to send · Shift+Enter for a new line · changes need your Confirm
                </p>
              </footer>
            </>
          )}
        </section>
      )}
    </>
  );
}
