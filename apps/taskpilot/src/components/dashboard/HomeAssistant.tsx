"use client";

/**
 * The ask box on the dashboard. Every other signed-in page has the same box
 * behind its Ask button (`AskAnywhere`), and the two share one conversation.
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

import {
  Activity,
  LayoutGrid,
  Store,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { STARTER_QUESTIONS, type StarterQuestion } from "@/lib/help/registry";
import { askAssistant, useOwnHelpAssistant } from "@/lib/help/use-help-assistant";
import { AskComposer } from "@/components/dashboard/assistant/AskComposer";
import { ExchangeList } from "@/components/dashboard/assistant/ExchangeList";
import { ChatActions, useChatView } from "@/components/dashboard/assistant/ChatActions";
import { ChatHistory } from "@/components/dashboard/assistant/ChatHistory";
import { ShareChat } from "@/components/dashboard/assistant/ShareChat";
import HowItWorks from "@/components/dashboard/assistant/HowItWorks";
import { CARD_TONES, trackSpotlight } from "@/components/dashboard/spotlight";

/** The starters' icons, named in the registry and drawn here. */
const CHIP_ICONS: Record<StarterQuestion["icon"], LucideIcon> = {
  board: LayoutGrid,
  team: UserPlus,
  shop: Store,
  workload: Activity,
};

export default function HomeAssistant({ name, userId }: { name?: string; userId?: string }) {
  // Shared with the Ask panel on every other page: one conversation, wherever
  // it was started (`use-help-assistant.ts`).
  // Someone else's conversation, left in the tab by switching accounts, is not
  // drawn while the store forgets it.
  const { mine, exchanges } = useOwnHelpAssistant(userId);
  const [view, setView] = useChatView(exchanges);

  // Left-aligned inside a centred header: the greeting above it is a banner, but
  // everything from the box down is read a line at a time.
  return (
    <div data-tour="dashboard-assistant" className="text-left">
      <AskComposer name={name} />

      {/* New chat, History and Share, out of the way at the right. Every chat is
          saved as it goes, so History is where an earlier one is picked up. */}
      {mine && <ChatActions view={view} onView={setView} className="mt-4 justify-end" />}

      {!mine ? null : view === "history" ? (
        <ChatHistory onDone={() => setView("chat")} className="mt-2 rounded-2xl border border-border/60 bg-card/60 p-3" />
      ) : view === "share" ? (
        <ShareChat me={userId} onDone={() => setView("chat")} className="mt-2 rounded-2xl border border-border/60 bg-card/60 p-3" />
      ) : (
        <ExchangeList exchanges={exchanges} className="mt-2" />
      )}

      {/* Four things worth asking, put where an empty page would otherwise be.
          They step aside once there is an answer on screen, because by then the
          answer is the thing being read. */}
      {exchanges.length === 0 && view === "chat" && (
        <div className="mt-10">
          <h2 className="home-rise text-center text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground" style={{ "--i": 4 } as React.CSSProperties}>
            Try asking
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {STARTER_QUESTIONS.map((starter, i) => {
              const Icon = CHIP_ICONS[starter.icon];
              return (
                <button
                  key={starter.question}
                  type="button"
                  style={{ "--i": 4 + i, "--tone": CARD_TONES[i % CARD_TONES.length].tone } as React.CSSProperties}
                  onClick={() => void askAssistant(starter.question, { name })}
                  onPointerMove={trackSpotlight}
                  className="home-rise spotlight glow-border flex h-full flex-col items-start gap-2.5 rounded-2xl bg-card p-3.5 text-left"
                >
                  <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${CARD_TONES[i % CARD_TONES.length].tile}`}>
                    <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  </span>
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
