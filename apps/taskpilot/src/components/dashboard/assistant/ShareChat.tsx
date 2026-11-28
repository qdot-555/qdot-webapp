"use client";

/**
 * Shares the open Ask chat: outside TaskPilot — WhatsApp, email, the device's
 * share sheet, the clipboard or a text file — or to a teammate or group in
 * Messages.
 *
 * Shows exactly what will be sent before anything is, since it lands in
 * somebody else's inbox and cannot be unsent from here. The outside options
 * only open the other app with the text filled in; the person still chooses
 * who it goes to and presses send there.
 */

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Check, ChevronDown, Copy, Download, Mail, MessageCircle, Search, Send, Share, Users } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { useHelpAssistant } from "@/lib/help/use-help-assistant";
import {
  chatFileName,
  chatTranscript,
  linkTranscript,
  emailLink,
  loadShareTargets,
  sendShare,
  whatsappLink,
  type ShareTarget,
  type ShareTargets,
} from "@/lib/help/share-chat";
import { cn } from "@/lib/utils";
// The circles Messages draws, so a teammate looks the same in both.
import { initials } from "@/components/chat/chat-ui";

const canNativeShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";
const noSubscribe = () => () => {};


/** One app to share to: a coloured circle with its name under it. */
function Tile({
  label,
  icon,
  tone,
  href,
  onClick,
  newTab,
}: {
  label: string;
  icon: ReactNode;
  tone: string;
  href?: string;
  onClick?: () => void;
  newTab?: boolean;
}) {
  const body = (
    <>
      <span
        className={cn(
          "flex h-11 w-11 items-center justify-center rounded-full shadow-sm transition-transform group-hover:-translate-y-0.5 group-active:scale-95",
          tone
        )}
      >
        {icon}
      </span>
      <span className="text-[11px] font-medium text-foreground/80">{label}</span>
    </>
  );
  const className =
    "group flex flex-col items-center gap-1.5 rounded-xl px-1 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return href ? (
    <a href={href} className={className} {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {body}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {body}
    </button>
  );
}

export function ShareChat({ me, onDone, className }: { me?: string; onDone: () => void; className?: string }) {
  const { exchanges, chats, chatId, partial } = useHelpAssistant();
  const [targets, setTargets] = useState<ShareTargets | null>(null);
  const [query, setQuery] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  // Set synchronously, so a second click in the same frame — which still reads
  // `sending` from before the re-render — does not post the chat twice.
  const inFlight = useRef(false);
  const [sent, setSent] = useState<Set<string>>(() => new Set());
  const [copied, setCopied] = useState(false);
  const [outcome, setOutcome] = useState<{ ok: boolean; message: string } | null>(null);
  const nativeShare = useSyncExternalStore(noSubscribe, canNativeShare, () => false);
  const outsideId = useId();
  const messagesId = useId();

  const title = chats?.find((chat) => chat.id === chatId)?.title ?? exchanges.at(-1)?.question ?? null;
  const text = useMemo(() => chatTranscript(exchanges, title, undefined, partial), [exchanges, title, partial]);
  // Shorter for WhatsApp and email, whose links break past a couple of
  // thousand characters; Copy and Download keep the whole chat.
  const linkText = useMemo(() => linkTranscript(exchanges, title, undefined, partial), [exchanges, title, partial]);
  const subject = `Ask TaskPilot: ${title ?? "chat"}`.slice(0, 120);
  const questions = exchanges.filter((exchange) => !exchange.pending).length;

  useEffect(() => {
    if (!me) return;
    let live = true;
    void loadShareTargets(me).then((loaded) => {
      if (live) setTargets(loaded);
    });
    return () => {
      live = false;
    };
  }, [me]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const shown = useMemo(() => {
    if (!targets?.ok) return [];
    const q = query.trim().toLowerCase();
    return q
      ? targets.targets.filter((t) => t.label.toLowerCase().includes(q) || t.detail.toLowerCase().includes(q))
      : targets.targets;
  }, [targets, query]);

  const send = async (target: ShareTarget) => {
    if (!targets?.ok || inFlight.current) return;
    inFlight.current = true;
    setSending(target.key);
    setOutcome(null);
    const result = await sendShare(targets.orgId, target, text).finally(() => {
      inFlight.current = false;
    });
    setSending(null);
    setOutcome(result);
    if (result.ok) setSent((current) => new Set(current).add(target.key));
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setOutcome({ ok: true, message: "Copied. Paste it anywhere." });
    } catch {
      setOutcome({ ok: false, message: "Couldn't copy. Open the preview below and copy it from there." });
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = chatFileName(title);
    link.click();
    // Freed a moment later: revoking at once can cancel the download.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setOutcome({ ok: true, message: `Saved as ${link.download}.` });
  };

  const shareSheet = async () => {
    try {
      await navigator.share({ title: subject, text });
    } catch (error) {
      // Closing the share sheet is not a failure.
      if ((error as Error).name !== "AbortError") {
        setOutcome({ ok: false, message: "Couldn't open sharing on this device. Use Copy instead." });
      }
    }
  };

  return (
    <div className={cn("space-y-5", className)}>
      {/* What is being shared, in a line, with the full text a click away. */}
      <details className="group/preview rounded-xl border border-border/70 bg-muted/30">
        <summary className="flex cursor-pointer select-none list-none items-center gap-2.5 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{title ?? "This chat"}</span>
            <span className="block text-xs text-muted-foreground">
              {questions} question{questions === 1 ? "" : "s"} · see exactly what will be sent
            </span>
          </span>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open/preview:rotate-180"
            aria-hidden
          />
        </summary>
        <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap break-words border-t border-border/60 px-3 py-2.5 font-sans text-xs leading-relaxed text-foreground/90">
          {text}
        </pre>
      </details>

      {outcome && (
        <p
          role="status"
          className={cn(
            "flex items-center gap-2 rounded-lg px-3 py-2 text-sm",
            outcome.ok
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : "bg-destructive/10 text-destructive"
          )}
        >
          {outcome.ok && <Check className="h-4 w-4 shrink-0" aria-hidden />}
          {outcome.message}
        </p>
      )}

      <section aria-labelledby={outsideId} className="space-y-2">
        <h3 id={outsideId} className="px-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Share outside TaskPilot
        </h3>
        <div className={cn("grid gap-1", nativeShare ? "grid-cols-5" : "grid-cols-4")}>
          <Tile
            label="WhatsApp"
            href={whatsappLink(linkText)}
            newTab
            tone="bg-[#25D366] text-white"
            icon={<MessageCircle className="h-5 w-5" aria-hidden />}
          />
          <Tile
            label="Email"
            href={emailLink(subject, linkText)}
            tone="bg-sky-500 text-white"
            icon={<Mail className="h-5 w-5" aria-hidden />}
          />
          <Tile
            label={copied ? "Copied!" : "Copy"}
            onClick={() => void copy()}
            tone={copied ? "bg-emerald-500 text-white" : "bg-muted text-foreground"}
            icon={copied ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
          />
          <Tile
            label="Download"
            onClick={download}
            tone="bg-muted text-foreground"
            icon={<Download className="h-5 w-5" aria-hidden />}
          />
          {nativeShare && (
            <Tile
              label="More"
              onClick={() => void shareSheet()}
              tone="bg-muted text-foreground"
              icon={<Share className="h-5 w-5" aria-hidden />}
            />
          )}
        </div>
        <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
          This leaves TaskPilot — check the figures in it are fine for whoever you send it to.
        </p>
      </section>

      {me && (
        <section aria-labelledby={messagesId} className="space-y-2">
          <h3 id={messagesId} className="px-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Send to a teammate
          </h3>
          {targets === null ? (
            <p className="flex items-center gap-2 px-1 py-2 text-sm text-muted-foreground">
              <LoadingSpinner size="sm" /> Loading your conversations…
            </p>
          ) : !targets.ok ? (
            <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">{targets.message}</p>
          ) : (
            <>
              {targets.targets.length > 5 && (
                <label className="flex items-center gap-2 rounded-xl border border-border/70 bg-card px-3 py-2 focus-within:border-primary/50">
                  <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
                  <span className="sr-only">Find a teammate or group</span>
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Find a teammate or group"
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  />
                </label>
              )}
              {shown.length === 0 ? (
                <p className="px-1 text-sm text-muted-foreground">
                  {targets.targets.length === 0 ? "No teammates to send to yet." : "Nobody by that name."}
                </p>
              ) : (
                <ul className="max-h-72 space-y-0.5 overflow-y-auto" aria-label="Send to">
                  {shown.map((target) => {
                    const group = target.detail.startsWith("Group");
                    const done = sent.has(target.key);
                    return (
                      <li key={target.key} className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-accent">
                        <span
                          aria-hidden
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                            group ? "bg-violet-500/15 text-violet-600 dark:text-violet-300" : "bg-primary/10 text-primary"
                          )}
                        >
                          {group ? <Users className="h-4 w-4" /> : initials(target.label.replace(/@.*/, ""))}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{target.label}</span>
                          <span className="block truncate text-xs text-muted-foreground">{target.detail}</span>
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant={done ? "outline" : "default"}
                          className="h-8 gap-1.5 rounded-full px-3 text-xs"
                          disabled={!!sending}
                          onClick={() => void send(target)}
                        >
                          {sending === target.key ? (
                            <LoadingSpinner size="sm" />
                          ) : done ? (
                            <Check className="h-3.5 w-3.5" aria-hidden />
                          ) : (
                            <Send className="h-3.5 w-3.5" aria-hidden />
                          )}
                          {done ? "Sent" : "Send"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </section>
      )}

      <Button type="button" variant="ghost" className="h-9 w-full rounded-xl text-sm text-muted-foreground" onClick={onDone}>
        Back to the chat
      </Button>
    </div>
  );
}
