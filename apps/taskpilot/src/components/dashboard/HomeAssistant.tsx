"use client";

/**
 * The ask box on the dashboard.
 *
 * A question goes to `/api/help/ask`, where Gemini answers it from the written
 * help index in `src/lib/help/registry.ts` — the app's own account of what it
 * does — and nothing else. The links under an answer are looked up from that
 * index here, so every page offered is one this app really serves.
 *
 * Four kinds of message never reach the model, because it is not the right thing
 * to answer them:
 *
 * - A hello is said back by name, instantly, by `greeting.ts`.
 * - "What can you do?" is about this box rather than about the app, so
 *   `capabilities.ts` answers it from the list of things that are actually wired
 *   up. The help index describes TaskPilot and has no entry for itself.
 * - A question about the asker's own orders — "give me the invoice for this",
 *   "what did I pay with" — is read off the order by `order-answer.ts`, because
 *   money should be reported, not phrased.
 * - An instruction — "make a board called Site Work", "add a column called Review
 *   to Site Work", "invite ravi@example.com as admin", "add a product called
 *   Cement Bag at ₹450, hsn 2523, 18% gst" — is turned into a plan by
 *   `actions.ts`, shown back in full, and only carried out once confirmed. Every
 *   write lands in the database the whole team shares, and an invitation puts a
 *   real email in someone's inbox, so the person who typed it is the one who
 *   decides it was understood correctly. A catalogue item is the exception that
 *   proves it: the plan lists the price, tax and HSN code it heard and says
 *   plainly which of them it did not, because those figures end up on invoices.
 *
 * A question with a file attached goes straight to the route. A greeting, an
 * order lookup and an instruction would all ignore what was attached, and the
 * file is the thing being asked about.
 *
 * If the request fails, or no key is configured, the same index is searched by
 * keyword in the browser and the matching entries are shown as they are
 * written. Either way the box answers, and either way it says "I don't have an
 * answer for that" rather than guessing — a helper that always produces a
 * paragraph sends people hunting for buttons that do not exist, and they trust
 * the next answer less.
 */

import { useId, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  FileText,
  LayoutGrid,
  Sparkles,
  Store,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { searchHelp } from "@/lib/help/search";
import { greetingReply, isGreeting } from "@/lib/help/greeting";
import {
  capabilities,
  isCapabilityQuestion,
  type Capabilities,
} from "@/lib/help/capabilities";
import { answerAboutOrders, type DataAnswer } from "@/lib/help/order-answer";
import { parseAction } from "@/lib/help/actions";
import { parseInvoiceRequest } from "@/lib/help/invoice-parse";
import { answerBilling, billingQuestion } from "@/lib/help/billing-answer";
import {
  isProblem,
  planAction,
  runPlan,
  type ActionPlan,
  type ActionResult,
} from "@/lib/help/run-action";
import { readOrders } from "@/app/marketplace/shop/orders-store";
import { STARTER_QUESTIONS, type StarterQuestion } from "@/lib/help/registry";
import type { HelpTopic } from "@/lib/help/types";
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
import HowItWorks from "@/components/dashboard/assistant/HowItWorks";
import { toPayload, type Attachment } from "@/lib/help/attachments";
import { Button } from "@/components/ui/button";

interface Exchange {
  id: number;
  question: string;
  /** True while the answer is still on its way. */
  pending: boolean;
  /** Prose from the model. Null when the answer is the index's own wording. */
  answer: string | null;
  topics: HelpTopic[];
  /** The asker's own figures, when the question was about their own data. */
  data?: DataAnswer;
  /** What was asked for, waiting on Confirm. Cleared once it has been run. */
  plan?: ActionPlan;
  /** True while the write is in flight, so Confirm cannot be pressed twice. */
  running?: boolean;
  /** What happened, once it has. */
  result?: ActionResult;
  /** What this box can do, when that is what was asked. */
  can?: Capabilities;
  /** Names of the files sent with the question, kept only to show them back. */
  fileNames?: string[];
  /** True when a file was sent and nothing could read it. */
  unread?: boolean;
}

interface AskResponse {
  ok?: boolean;
  answer?: string | null;
  topics?: HelpTopic[];
  readFiles?: boolean;
}

/** The starters' icons, named in the registry and drawn here. */
const CHIP_ICONS: Record<StarterQuestion["icon"], LucideIcon> = {
  board: LayoutGrid,
  team: UserPlus,
  shop: Store,
  workload: Activity,
};

/**
 * How tall the box may grow before it starts scrolling instead — `max-h-56` on
 * the element, repeated here because the growing is done in JavaScript. Past
 * this the words are further from the button than they are useful.
 */
const MAX_BOX_HEIGHT = 224;

/** Fits the box to what has been typed, so a long instruction is all visible. */
function grow(box: HTMLTextAreaElement | null) {
  if (!box) return;
  box.style.height = "auto";
  box.style.height = `${Math.min(box.scrollHeight, MAX_BOX_HEIGHT)}px`;
}

export default function HomeAssistant({ name }: { name?: string }) {
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const inputId = useId();
  // A counter rather than a timestamp: two quick questions in the same
  // millisecond would otherwise share a key and a slot.
  const asked = useRef(0);
  // Held only to set the box's height as it fills, and to put it back after
  // sending — the words themselves stay in state.
  const box = useRef<HTMLTextAreaElement>(null);

  function settle(
    id: number,
    answer: string | null,
    topics: HelpTopic[],
    unread = false
  ) {
    setExchanges((current) =>
      current.map((exchange) =>
        exchange.id === id
          ? { ...exchange, pending: false, answer, topics, unread }
          : exchange
      )
    );
  }

  function update(id: number, changes: Partial<Exchange>) {
    setExchanges((current) =>
      current.map((exchange) =>
        exchange.id === id ? { ...exchange, ...changes } : exchange
      )
    );
  }

  /**
   * Plans already sent to be run, latched the moment Confirm is pressed.
   *
   * `running` disables the button, but two clicks in the same frame both read the
   * state from before the re-render, so on its own it does not stop a double
   * write. This is a ref because it has to be true *synchronously* — the second
   * click has to see it. Every write here lands in the workspace the whole team
   * shares, and an invitation puts real mail in somebody's inbox, so twice is not
   * a cosmetic problem.
   */
  const confirmed = useRef(new Set<number>());

  /** Confirmed: do it, then say what happened. */
  async function confirm(id: number, plan: ActionPlan) {
    if (confirmed.current.has(id)) return;
    confirmed.current.add(id);

    update(id, { running: true });
    const result = await runPlan(plan);
    // The plan goes when the result arrives, so nothing on screen still claims to
    // be pending. runPlan reports a failure rather than throwing, so the latch is
    // never left holding a card that could not be run.
    update(id, { running: false, plan: undefined, result });
  }

  function cancel(id: number) {
    update(id, {
      plan: undefined,
      result: { ok: true, message: "Left alone — nothing was created." },
    });
  }

  async function ask(question: string) {
    const trimmed = question.trim();
    if (!trimmed) return;

    const id = ++asked.current;
    // A file is something to be read, so an attached question goes straight to
    // the route — a greeting, an order lookup or an instruction would all ignore
    // what was attached.
    const sent = files;
    const hasFiles = sent.length > 0;
    // A hello is said back straight away: no request, no spinner, no waiting.
    const hello = !hasFiles && isGreeting(trimmed) ? greetingReply(name) : null;
    // "What can you do?" is about this box, so this box answers it. The help
    // index describes the app and has nothing to say about itself, which is why
    // the question used to come back as "I don't have an answer for that".
    const can =
      !hasFiles && !hello && isCapabilityQuestion(trimmed)
        ? capabilities()
        : undefined;
    // "What did I order?" is answered from the order, not from help text and not
    // by a model — the figures are the person's own and are read off as written.
    // Billing first: "create invoice for …" and "how much is to collect?" are
    // about this workspace's billing, not the buyer's own shop orders.
    const invoice = hasFiles || hello || can ? null : parseInvoiceRequest(trimmed);
    const billing =
      hasFiles || hello || can || invoice ? null : billingQuestion(trimmed);
    const data =
      hasFiles || hello || can || invoice || billing
        ? undefined
        : answerAboutOrders(trimmed, readOrders()) ?? undefined;
    // "Make a board called Site Work" is an instruction. It is worked out, shown
    // back, and only carried out once confirmed.
    const wanted =
      invoice ??
      (hasFiles || hello || can || data || billing ? null : parseAction(trimmed));
    const settled = !!hello || !!can || !!data;
    setExchanges((current) => [
      // Newest first, so the answer to what was just asked is the thing under
      // the box rather than something to scroll for.
      {
        id,
        question: trimmed,
        pending: !settled,
        answer: hello,
        topics: [],
        can,
        data,
        ...(hasFiles ? { fileNames: sent.map((file) => file.name) } : {}),
      },
      ...current,
    ]);
    setQuery("");
    setFiles([]);
    setFileProblem(null);
    // Back to its resting height, since the words it had grown for are gone.
    if (box.current) box.current.style.height = "";
    if (settled) return;

    if (billing) {
      update(id, { pending: false, data: await answerBilling(billing) });
      return;
    }

    if (wanted) {
      const planned = await planAction(wanted);
      if (isProblem(planned)) {
        update(id, {
          pending: false,
          result: {
            ok: false,
            message: planned.problem,
            href: planned.href,
            linkLabel: planned.linkLabel,
          },
        });
      } else {
        update(id, { pending: false, plan: planned });
      }
      return;
    }

    try {
      const response = await fetch("/api/help/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          ...(hasFiles ? { attachments: toPayload(sent) } : {}),
        }),
      });
      if (!response.ok) throw new Error(String(response.status));

      const data = (await response.json()) as AskResponse;
      settle(id, data.answer ?? null, data.topics ?? [], data.readFiles === false);
    } catch {
      // Offline, signed out, or the route is unhappy: the index is right here.
      // It cannot open a file, though, so an attached question says so.
      settle(id, null, searchHelp(trimmed), hasFiles);
    }
  }

  // Left-aligned inside a centred header: the greeting above it is a banner, but
  // everything from the box down is read a line at a time.
  return (
    <div data-tour="dashboard-assistant" className="text-left">
      {/* The composer: one soft rounded panel, tall enough from the start that a
          sentence or two is clearly welcome, and taller as it fills. Attached
          files on top, the words in the middle, the two buttons on a line of
          their own underneath — so the paperclip has somewhere to live that is
          not in the way of typing. */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          ask(query);
        }}
        className="rounded-2xl border border-border/70 bg-card px-5 pb-4 pt-5 shadow-[0_8px_32px_rgba(0,0,0,0.06)] transition-colors focus-within:border-primary/50 dark:shadow-[0_8px_32px_rgba(0,0,0,0.4)]"
      >
        <label htmlFor={inputId} className="sr-only">
          Ask a question about TaskPilot
        </label>
        <AttachmentChips
          attachments={files}
          onRemove={(id) =>
            setFiles((current) => current.filter((file) => file.id !== id))
          }
        />
        <textarea
          id={inputId}
          ref={box}
          value={query}
          rows={3}
          onChange={(event) => {
            setQuery(event.target.value);
            grow(event.target);
          }}
          onKeyDown={(event) => {
            // Enter sends and Shift+Enter starts a line, the pair every other
            // message box uses — so a habit from elsewhere does the right thing.
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              ask(query);
            }
          }}
          // One real example rather than an invitation to "ask anything" — the
          // thing people cannot guess is that a plain sentence is enough. Short
          // enough to stay on one line, because a placeholder that wraps looks
          // like words somebody has already typed.
          placeholder="Create a board called Site Work — or ask how something works"
          autoComplete="off"
          maxLength={500}
          className="min-h-[78px] w-full resize-none overflow-y-auto border-0 bg-transparent text-base leading-relaxed outline-none placeholder:text-muted-foreground/70 max-h-56"
        />
        <div className="mt-1 flex items-center gap-3">
          <AttachButton
            attachments={files}
            onAdd={(added) => {
              setFiles((current) => [...current, ...added]);
              setFileProblem(null);
            }}
            onProblem={setFileProblem}
          />
          {/* Pushes the send button to the far end, so the two things you can press
              are not sitting next to each other. */}
          <div className="flex-1" />
          {/* Labelled rather than a bare arrow: this button can create something,
              and a word says that more plainly than an icon does. */}
          <Button
            type="submit"
            className="h-9 shrink-0 gap-2 rounded-xl px-5 text-sm font-semibold"
            disabled={!query.trim()}
            // A file on its own says nothing about what to do with it, so a line
            // of words is still what sends.
            title={
              files.length > 0 && !query.trim()
                ? "Say what to do with the file"
                : "Ask"
            }
          >
            Ask
            <ArrowRight className="h-[15px] w-[15px]" aria-hidden />
          </Button>
        </div>
      </form>

      {/* Only when something is wrong with a file. The line that used to sit here
          permanently said what "How it works" below now says in full, and a
          standing caption under an empty box is just noise to read past. */}
      {fileProblem && (
        <p role="status" className="mt-2.5 px-1 text-xs text-destructive">
          {fileProblem}
        </p>
      )}

      {exchanges.length > 0 && (
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={() => setExchanges([])}
            className="rounded-full px-3 py-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Clear
          </button>
        </div>
      )}

      {/* Announced, so a screen reader hears the answer without hunting for it. */}
      <div aria-live="polite" className="mt-2 space-y-5">
        {exchanges.map((exchange) => (
          <div key={exchange.id} className="space-y-2">
            {/* The question sits to the right, the way the side of a chat says
                whose words these are without a label spelling it out. */}
            <div className="flex flex-col items-end gap-1">
              <p className="max-w-[85%] rounded-2xl bg-primary/10 px-3.5 py-2 text-sm text-foreground">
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

            {exchange.pending ? (
              <p className="flex items-center gap-2 text-left text-sm text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 animate-pulse text-primary" aria-hidden />
                Thinking…
              </p>
            ) : exchange.plan ? (
              <PlanCard
                plan={exchange.plan}
                running={!!exchange.running}
                onConfirm={() => confirm(exchange.id, exchange.plan!)}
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
          </div>
        ))}
      </div>

      {/* Four things worth asking, put where an empty page would otherwise be.
          They step aside once there is an answer on screen, because by then the
          answer is the thing being read. */}
      {exchanges.length === 0 && (
        <div className="mt-10">
          <h2 className="text-center text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Try asking
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {STARTER_QUESTIONS.map((starter) => {
              const Icon = CHIP_ICONS[starter.icon];
              return (
                <button
                  key={starter.question}
                  type="button"
                  onClick={() => ask(starter.question)}
                  className="flex h-full flex-col items-start gap-2 rounded-2xl border border-border/60 bg-card/60 p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent"
                >
                  <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                  <span className="text-sm font-medium leading-snug">
                    {starter.label}
                  </span>
                </button>
              );
            })}
          </div>

          <HowItWorks />
        </div>
      )}
    </div>
  );
}
