"use client";

/**
 * The ask box's conversation, shared by every place the box is shown, and kept
 * as chats the person can go back to.
 *
 * The dashboard has the box on the page, and every other signed-in page has it
 * behind the Ask button. They are one assistant, not two: a question asked on
 * Billing is still there on the dashboard, and an invoice planned on one page can
 * be confirmed from another. So the conversation lives here, in the module,
 * rather than in a component — the pages have different layouts, and a
 * component's state goes with its layout when the person moves between them. An
 * answer that arrives after the page has changed still lands, because nothing it
 * writes to was unmounted.
 *
 * Each conversation is a chat saved to the person's account
 * (`/api/assistant/conversations`, the `assistant_conversations` and
 * `assistant_messages` tables): the first question starts one, every answer is
 * written to it as it settles, and History lists them to reopen or delete. A
 * chat is only created once something is asked, so opening the box and closing
 * it again leaves nothing behind. Only what was shown is saved — the question,
 * the answer and its cards — never the attached files, which are named only.
 *
 * Confirm goes through the server when the plan was saved: it claims the plan
 * first, and a plan can be claimed once, so a reopened chat in two tabs cannot
 * create the same invoice twice, a plan made in another workspace is refused,
 * and one left for over an hour has to be asked for again. If saving failed the
 * plan still works from the page, guarded as before by the latch below.
 *
 * How a message is answered — greeting, "what can you do", billing figures, shop
 * orders, an instruction to plan and confirm, or the help index through Gemini —
 * is described on `HomeAssistant`.
 */

import { useEffect, useSyncExternalStore } from "react";
import { searchHelp } from "@/lib/help/search";
import { greetingReply, isGreeting } from "@/lib/help/greeting";
import { capabilities, isCapabilityQuestion, type Capabilities } from "@/lib/help/capabilities";
import { answerAboutOrders, type DataAnswer } from "@/lib/help/order-answer";
import { parseAction } from "@/lib/help/actions";
import { parseInvoiceRequest } from "@/lib/help/invoice-parse";
import { answerBilling, billingQuestion } from "@/lib/help/billing-answer";
import { isProblem, planAction, runPlan, type ActionPlan, type ActionResult } from "@/lib/help/run-action";
import { readOrders } from "@/app/marketplace/shop/orders-store";
import { toPayload, type Attachment } from "@/lib/help/attachments";
import { CANCELLED_MESSAGE, parseAssistantPayload, titleFromQuestion, type AssistantPayload } from "@/lib/assistant/payload";
import {
  cancelSavedPlan,
  claimPlan,
  createChat,
  listChats,
  loadChat,
  removeChat,
  saveExchange,
  type PlanNow,
  type SavedChat,
  type SavedMessage,
} from "@/lib/help/chat-api";
import type { HelpTopic } from "@/lib/help/types";
import { flushResults, recordResult, worthRetrying } from "@/lib/help/plan-results";
import { listenForWorkspaceSwitches, WORKSPACE_SWITCHED_EVENT } from "@/lib/workspace-events";

export interface Exchange {
  /** Also the exchange's id on the server, so a retried save is not stored twice. */
  id: string;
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
  /** Why the last Confirm did nothing, when pressing it again may work. */
  notice?: string;
  /** What this box can do, when that is what was asked. */
  can?: Capabilities;
  /** Names of the files sent with the question, kept only to show them back. */
  fileNames?: string[];
  /** True when a file was sent and nothing could read it. */
  unread?: boolean;
  /** The saved chat and answer, once written. */
  chatId?: string;
  messageId?: string;
  /**
   * Set when it could not be saved: shown here, missing from History. "full"
   * when that is because History already holds as many chats as it keeps;
   * "workspace" when the chat belongs to a workspace other than the one now
   * open; "no-workspace" when none is open.
   */
  unsaved?: boolean | "full" | "workspace" | "no-workspace";
}

/** A saved chat, as History lists it. */
export type ChatSummary = SavedChat;

export interface AssistantState {
  /** The open chat, newest exchange first. */
  exchanges: Exchange[];
  /** The open chat's id, or null until its first question is saved. */
  chatId: string | null;
  /** Saved chats, newest first; null until History is first opened. */
  chats: ChatSummary[] | null;
  /** True while a chat picked from History is loading. */
  loading: boolean;
  /**
   * True while History's list is loading. Kept apart from `loading`, so the
   * list arriving does not make its rows clickable while a chat still opens.
   */
  listing: boolean;
  /** What went wrong loading History or a chat, said in a line. */
  problem: string | null;
  /**
   * True when the open chat's start could not be loaded: what is on screen is
   * its latest part only, and Share says so.
   */
  partial: boolean;
  /** Whose conversation this is; null until a page says who is signed in. */
  owner: string | null;
}

interface AskResponse {
  ok?: boolean;
  answer?: string | null;
  topics?: HelpTopic[];
  readFiles?: boolean;
}

const EMPTY: AssistantState = {
  exchanges: [],
  chatId: null,
  chats: null,
  loading: false,
  listing: false,
  problem: null,
  partial: false,
  owner: null,
};

let state: AssistantState = EMPTY;
const listeners = new Set<() => void>();

/**
 * Bumped whenever another chat is opened or a new one started, so a chat being
 * created or loaded for the one before does not take over the one now open.
 */
let session = 0;
/** The open chat being created by its first question, shared by any question asked meanwhile. */
let creating: Promise<string | null> | null = null;
/**
 * Saves still on their way, so Confirm can wait for the plan's message id. Each
 * resolves to where the exchange was saved, so Confirm has it even if the
 * exchange has left the screen (New chat, another chat opened) meanwhile.
 */
const saving = new Map<string, Promise<SavedAt | null>>();
/**
 * `refused`: the status the save was turned away with, when it was;
 * `noWorkspace`: refused because no workspace is open.
 */
type SavedAt = { chatId: string; messageId: string | null; refused?: number; noWorkspace?: boolean };
/**
 * Bumped by each `openChat`, and by each question asked: a chat still loading
 * does not replace a question asked after it was clicked.
 */
let opening = 0;
/** `openChat` calls alone, so only the newest one stops the spinner. */
let openCalls = 0;
/** `loadChats` calls, so only the newest one stops History's spinner. */
let listCalls = 0;
/**
 * Chats being deleted in this tab, and those deleted with the `loadChats` call
 * that was newest when the delete landed: a list asked for before then may
 * have been read before the delete and would otherwise bring them back.
 */
const deleting = new Set<string>();
const deleted = new Map<string, number>();

/**
 * Plans already sent to be run, latched the moment Confirm is pressed.
 *
 * `running` disables the button, but two clicks in the same frame both read the
 * state from before the re-render, so on its own it does not stop a double
 * write. This has to be true *synchronously* — the second click has to see it.
 * Every write lands in the workspace the whole team shares, and an invitation
 * puts real mail in somebody's inbox, so twice is not a cosmetic problem.
 */
const confirmed = new Set<string>();
/** Plans whose last claim may have landed although its answer never came back. */
const unsure = new Set<string>();

function set(changes: Partial<AssistantState>) {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
}

if (typeof window !== "undefined") {
  // A chat belongs to the workspace it was started in, and the server will not
  // run a plan saved there from another. Switching starts a new chat, and
  // History is read again, since it lists one workspace's chats.
  // Including a switch made in another tab: the active workspace is the
  // account's, and the server refuses saves into the old one's chat.
  listenForWorkspaceSwitches();
  window.addEventListener(WORKSPACE_SWITCHED_EVENT, () => {
    scope += 1;
    // Shown, or still loading for the first time: either way History is open.
    const shown = state.chats !== null || state.listing;
    newChat();
    set({ chats: null });
    // History may be open on screen; it is read again rather than left blank.
    if (shown) void loadChats();
  });
}

/**
 * Bumped when History stops being the same list: another workspace, or another
 * person signed in. A list, or a save, still on its way for the old one is not
 * put into the new one's History.
 */
let scope = 0;

/**
 * An id for a new exchange, in the UUID shape the server stores it as.
 * `crypto.randomUUID` exists only on https and localhost; the app opened over
 * plain http — a phone on the office network — still has `getRandomValues`.
 */
function newExchangeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function update(id: string, changes: Partial<Exchange>) {
  set({ exchanges: state.exchanges.map((exchange) => (exchange.id === id ? { ...exchange, ...changes } : exchange)) });
}

const find = (id: string) => state.exchanges.find((exchange) => exchange.id === id);

/** The assistant: the open chat, History, and whether either is loading. */
export function useHelpAssistant(): AssistantState {
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}

/**
 * The assistant as `userId` may see it, for a place that hosts the chat (the
 * dashboard box, the Ask panel). It ties the store to that person, and until
 * it has — the moment after another account signs in on the same tab — `mine`
 * is false and nothing of the last person's chat or History is handed out. A
 * host draws its New chat, History and Share only when `mine`.
 */
export function useOwnHelpAssistant(userId: string | undefined): AssistantState & { mine: boolean } {
  const assistant = useHelpAssistant();
  useEffect(() => {
    if (userId) bindAssistantUser(userId);
  }, [userId]);
  const mine = isMine(assistant, userId);
  return mine ? { ...assistant, mine } : { ...EMPTY, owner: assistant.owner, mine };
}

// ---------------------------------------------------------------------------
// Saving
// ---------------------------------------------------------------------------

/** What is stored with an answer, so it can be drawn again exactly. */
function payloadOf(exchange: Exchange): AssistantPayload {
  return {
    ...(exchange.topics.length ? { topics: exchange.topics } : {}),
    ...(exchange.plan ? { plan: exchange.plan } : {}),
    ...(exchange.result ? { result: exchange.result } : {}),
    ...(exchange.can ? { can: exchange.can } : {}),
    ...(exchange.data ? { data: exchange.data } : {}),
    ...(exchange.fileNames ? { fileNames: exchange.fileNames } : {}),
    ...(exchange.unread ? { unread: true } : {}),
  };
}

/**
 * The answer as text. Prose is stored as written; a card is stored as its title,
 * so the row reads sensibly in the table, and is drawn again from the payload.
 */
function bodyOf(exchange: Exchange): string {
  return (
    exchange.answer ??
    exchange.result?.message ??
    exchange.plan?.title ??
    exchange.data?.title ??
    exchange.can?.lead ??
    ""
  ).slice(0, 8000);
}

function statusOf(exchange: Exchange): string {
  if (exchange.result) return exchange.result.ok ? "completed" : "failed";
  return exchange.plan ? "pending_plan" : "final";
}

/** True when the last chat could not be started because History is full. */
let historyFull = false;
/** True when it could not be started because no workspace is open. */
let noWorkspaceOpen = false;

/** The open chat's id, creating the chat on its first question. */
function currentChat(): Promise<string | null> {
  if (state.chatId) return Promise.resolve(state.chatId);
  if (creating) return creating;
  // Already refused for being full: asking again would only be refused again,
  // and spend the rate limit that keeps the "full" reason readable.
  if (historyFull || noWorkspaceOpen) return Promise.resolve(null);
  const mine = session;
  creating = (async () => {
    const created = await createChat();
    const chat = typeof created === "string" ? null : created;
    if (session === mine) {
      creating = null;
      historyFull = created === "full";
      noWorkspaceOpen = created === "no-workspace";
      if (chat) {
        set({
          chatId: chat.id,
          chats: state.chats && [{ id: chat.id, title: chat.title, updatedAt: chat.updatedAt }, ...state.chats],
        });
      }
    }
    return chat?.id ?? null;
  })();
  return creating;
}

/**
 * Stops using a chat that can no longer be written to. If it is the open one,
 * the conversation stays on screen but the next question starts a new chat.
 * `gone`: deleted, so it leaves History too.
 */
function forgetChat(chatId: string, gone: boolean) {
  if (state.chatId === chatId) {
    session += 1;
    creating = null;
    set({ chatId: null });
  }
  if (gone && state.chats?.some((chat) => chat.id === chatId)) {
    set({ chats: state.chats.filter((chat) => chat.id !== chatId) });
  }
}

/**
 * Writes a settled exchange to its chat, and keeps History's order and title
 * right. Given the exchange rather than reading it back from the screen: if
 * another chat was opened while the answer was on its way, the answer is gone
 * from view but still belongs in the chat it was asked in.
 */
function save(exchange: Exchange, chat: Promise<string | null>) {
  const { id } = exchange;
  const askedIn = scope;
  const done = (async (): Promise<SavedAt | null> => {
    const chatId = await chat;
    if (!chatId) {
      update(id, { unsaved: historyFull ? "full" : noWorkspaceOpen ? "no-workspace" : true });
      return null;
    }
    const written = await writeExchange(chatId, exchange);
    if (!("id" in written)) {
      update(id, {
        chatId,
        unsaved: written.status === 409 ? (written.noWorkspace ? "no-workspace" : "workspace") : true,
      });
      // Deleted (in another tab, say), or no longer in the open workspace: the
      // next question starts a new chat rather than being refused the same
      // way — and its plans are claimed again rather than run unguarded.
      if (written.status === 404 || written.status === 409) forgetChat(chatId, written.status === 404);
      return { chatId, messageId: null, refused: written.status, noWorkspace: written.noWorkspace };
    }
    const messageId = written.id;
    update(id, { chatId, messageId, unsaved: false });
    if (state.chats && scope === askedIn) {
      const listed = state.chats.find((c) => c.id === chatId);
      if (listed) {
        // To the top of History. A chat created here has no title until its
        // first question is saved; the server titles it from that question.
        const title = listed.title ?? titleFromQuestion(exchange.question);
        const updatedAt = new Date().toISOString();
        set({ chats: [{ ...listed, title, updatedAt }, ...state.chats.filter((c) => c.id !== chatId)] });
      } else {
        // Not in the list read earlier, so its title is not known here: read
        // History again rather than guess one.
        void loadChats();
      }
    }
    return { chatId, messageId };
  })().finally(() => saving.delete(id));
  saving.set(id, done);
}

/**
 * One exchange written to a chat. The server keys it by the exchange's id, so
 * writing it again returns the row already there rather than a second one.
 */
function writeExchange(
  chatId: string,
  exchange: Exchange
): Promise<{ id: string } | { status: number; noWorkspace?: boolean }> {
  return saveExchange(chatId, {
    clientExchangeId: exchange.id,
    userBody: exchange.question,
    assistantBody: bodyOf(exchange),
    payload: payloadOf(exchange),
    status: statusOf(exchange),
  });
}

// ---------------------------------------------------------------------------
// Asking
// ---------------------------------------------------------------------------

/** Asks one question, with any files attached to it. */
export async function askAssistant(
  question: string,
  { files = [], name }: { files?: Attachment[]; name?: string } = {}
): Promise<void> {
  const trimmed = question.trim();
  if (!trimmed) return;

  const id = newExchangeId();
  // A chat still loading from History does not replace what is asked now.
  opening += 1;
  // Started now, so the answer goes to the chat it was asked in even if another
  // is opened before it arrives.
  const chat = currentChat();
  // A file is something to be read, so an attached question goes straight to
  // the route — a greeting, an order lookup or an instruction would all ignore
  // what was attached.
  const hasFiles = files.length > 0;
  // A hello is said back straight away: no request, no spinner, no waiting.
  const hello = !hasFiles && isGreeting(trimmed) ? greetingReply(name) : null;
  // "What can you do?" is about this box, so this box answers it.
  const can = !hasFiles && !hello && isCapabilityQuestion(trimmed) ? capabilities() : undefined;
  // Billing first: "create invoice for …" and "how much is to collect?" are
  // about this workspace's billing, not the buyer's own shop orders.
  const invoice = hasFiles || hello || can ? null : parseInvoiceRequest(trimmed);
  const billing = hasFiles || hello || can || invoice ? null : billingQuestion(trimmed);
  // "What did I order?" is read off the order, not phrased by a model.
  const data =
    hasFiles || hello || can || invoice || billing
      ? undefined
      : answerAboutOrders(trimmed, readOrders()) ?? undefined;
  // "Make a board called Site Work" is an instruction: worked out, shown back,
  // and only carried out once confirmed.
  const wanted = invoice ?? (hasFiles || hello || can || data || billing ? null : parseAction(trimmed));
  const settled = !!hello || !!can || !!data;

  // Newest first, so the answer to what was just asked is the thing under the
  // box rather than something to scroll for.
  const asked: Exchange = {
    id,
    question: trimmed,
    pending: !settled,
    answer: hello,
    topics: [],
    can,
    data,
    ...(hasFiles ? { fileNames: files.map((file) => file.name) } : {}),
  };
  set({ problem: null, exchanges: [asked, ...state.exchanges] });

  /** The answer is in: show it, then write it to the chat. */
  const settle = (changes: Partial<Exchange>) => {
    update(id, { pending: false, ...changes });
    save({ ...asked, pending: false, ...changes }, chat);
  };

  if (settled) return settle({});

  if (billing) return settle({ data: await answerBilling(billing) });

  if (wanted) {
    const planned = await planAction(wanted);
    return settle(
      isProblem(planned)
        ? { result: { ok: false, message: planned.problem, href: planned.href, linkLabel: planned.linkLabel } }
        : { plan: planned }
    );
  }

  try {
    const response = await fetch("/api/help/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: trimmed, ...(hasFiles ? { attachments: toPayload(files) } : {}) }),
    });
    if (!response.ok) throw new Error(String(response.status));
    const reply = (await response.json()) as AskResponse;
    settle({ answer: reply.answer ?? null, topics: reply.topics ?? [], unread: reply.readFiles === false });
  } catch {
    // Offline, signed out, or the route is unhappy: the index is right here.
    // It cannot open a file, though, so an attached question says so.
    settle({ answer: null, topics: searchHelp(trimmed), unread: hasFiles });
  }
}

// ---------------------------------------------------------------------------
// Confirm and cancel
// ---------------------------------------------------------------------------

/** Why the server would not hand the plan over, as the person should hear it. */
function refused(status: number, error?: string, message?: string): ActionResult | null {
  if (error === "workspace_mismatch") {
    return { ok: false, message: message ?? "This plan was made in a different workspace. Switch back or ask again." };
  }
  if (status === 410) return { ok: false, message: "This plan expired. Ask again if you still want it done." };
  if (status === 409) return { ok: false, message: "This was already confirmed or cancelled — nothing more was done." };
  return null;
}

/**
 * Why Confirm found the plan no longer waiting, from what the server says it
 * became. `unsure`: an earlier Confirm from here may have landed although its
 * answer was lost — so a claim still running may be that one, which nothing
 * here went on to run.
 */
function claimedElsewhere(now: PlanNow | undefined, unsure: boolean): ActionResult {
  if (unsure && (!now || now.status === "running")) {
    return {
      ok: false,
      message:
        "The earlier Confirm reached the server but its answer was lost, so this may not have been done. Check, and ask again if it's missing.",
    };
  }
  if (!now) return { ok: false, message: "This was already confirmed or cancelled — nothing more was done." };
  return settledElsewhere(now.status, now.result, "confirmed");
}

/** Sends the results kept for `owner` from an earlier page, while they are still the one signed in. */
export function flushUnrecordedResults(owner: string): Promise<void> {
  return flushResults(owner, () => state.owner === owner);
}

/** Confirmed: do it, then say what happened. */
export async function confirmPlan(id: string, plan: ActionPlan): Promise<void> {
  if (confirmed.has(id)) return;
  confirmed.add(id);
  // Read now, while it is on screen: by the time the save below lands, another
  // chat may be open and this exchange gone from the state.
  const shown = find(id);
  update(id, { running: true, notice: undefined });

  // A plan just asked for may still be on its way to the chat.
  const saved = await saving.get(id);
  const chatId = saved?.chatId ?? shown?.chatId;
  let messageId = saved?.messageId ?? shown?.messageId ?? null;
  // Saved, but the reply with its id was lost: written again, which returns
  // the same row, so the plan is claimed rather than run unguarded.
  let refusedWith = saved?.refused;
  let noWorkspace = saved?.noWorkspace;
  if (chatId && !messageId && shown) {
    const written = await writeExchange(chatId, { ...shown, plan });
    if ("id" in written) messageId = written.id;
    else {
      refusedWith = written.status;
      noWorkspace = written.noWorkspace;
    }
  }
  // Why it could not be saved decides what happens:
  // - The chat was deleted (404), or the server would not take the plan (400):
  //   there is no row, so nothing in History can run it a second time. It runs
  //   here once, guarded by the latch, as a plan that was never saved does.
  // - The workspace was switched in another tab (409): the plan was worked out
  //   for one workspace and this tab shows another, so it is not run.
  // - Not reached, or busy: pressing again may work.
  const unguarded = refusedWith === 404 || refusedWith === 400;
  if (chatId && !messageId && !unguarded) {
    if (refusedWith === 409) {
      update(id, {
        running: false,
        plan: undefined,
        result: {
          ok: false,
          message: noWorkspace
            ? "No workspace is open, so this wasn't done. Choose one, then ask again."
            : "This chat belongs to a different workspace than the one now open, so this wasn't done. Ask again here if you still want it.",
        },
      });
      return;
    }
    confirmed.delete(id);
    update(id, {
      running: false,
      notice:
        refusedWith === 429
          ? "Too many requests just now. Wait a minute, then press Confirm again."
          : "Couldn't reach the server, so nothing was done. Press Confirm to try again.",
    });
    return;
  }
  const exchange = chatId && messageId ? { chatId, messageId } : null;
  if (!exchange && chatId) update(id, { unsaved: true });

  if (exchange) {
    const claim = await claimPlan(exchange.chatId, exchange.messageId);
    if (!claim.ok) {
      // After a Confirm whose answer was lost, "not pending" may be that very
      // Confirm, which landed on the server — yet nothing ran here, because the
      // plan only runs once this tab holds the claim. Neither "done" nor
      // "nothing was done" is known, so neither is said.
      const result =
        claim.status === 409 && !claim.error?.includes("workspace")
          ? claimedElsewhere(claim.now, unsure.has(id))
          : claim.status === 404 && claim.error === "not_found"
            ? // The chat is there; this plan is not in it.
              { ok: false, message: "This plan is no longer in the chat, so nothing was done. Ask again if you still want it." }
            : refused(claim.status, claim.error, claim.message);
      if (claim.status === 0 || claim.status >= 500) unsure.add(id);
      if (result) {
        unsure.delete(id);
        // The card is gone, so there is nothing to press twice; and the same
        // plan reopened from History later must be able to try again (the
        // server decides then whether it may run).
        confirmed.delete(id);
        update(id, { running: false, plan: undefined, result });
      } else {
        // Not reached, or the server had a problem: pressing again is safe,
        // because if the claim did land the server refuses a second one.
        confirmed.delete(id);
        if (claim.status === 404) forgetChat(exchange.chatId, true);
        update(id, {
          running: false,
          notice:
            claim.status === 404
              ? "This chat was deleted, so this can't be confirmed from it. Ask again in a new chat."
              : "Couldn't get an answer from the server. Press Confirm to try again.",
        });
      }
      return;
    }
    unsure.delete(id);
    const result = await runPlan(plan);
    // Done either way, so the result is shown even if recording it fails.
    update(id, { running: false, plan: undefined, result });
    // Whose it is, read now: by the time the retries give up another person
    // may have signed in on this tab.
    await recordResult(exchange.chatId, exchange.messageId, result, state.owner);
    return;
  }

  // Not saved, so there is nothing to claim: the latch is the guard.
  const result = await runPlan(plan);
  // The plan goes when the result arrives, so nothing on screen still claims to
  // be pending. runPlan reports a failure rather than throwing, so the latch is
  // never left holding a card that could not be run.
  update(id, { running: false, plan: undefined, result });
}

export async function cancelPlan(id: string): Promise<void> {
  const shown = find(id);
  update(id, { plan: undefined, notice: undefined, result: { ok: true, message: CANCELLED_MESSAGE } });
  const saved = await saving.get(id);
  const chatId = saved?.chatId ?? shown?.chatId;
  let messageId = saved?.messageId ?? shown?.messageId ?? null;
  // Saved, but the reply with its id was lost: written again to get it, as
  // Confirm does, so the plan is not left waiting in History to be confirmed.
  if (chatId && !messageId && shown?.plan) {
    const written = await writeExchange(chatId, shown);
    if ("id" in written) messageId = written.id;
  }
  if (!chatId || !messageId) return;
  const { status, now } = await cancelSavedPlan(chatId, messageId);
  // No longer waiting on the server: say what it became there, not what this
  // tab assumed. Cancelled elsewhere already is still "left alone".
  if (status === 409 && now?.status !== "cancelled") {
    update(id, { result: settledElsewhere(now?.status, now?.result, "cancelled") });
  } else if (worthRetrying(status) && shown?.plan) {
    // Not recorded, so the plan is still waiting on the server and could be
    // confirmed from History: it comes back, with Cancel to press again.
    update(id, {
      plan: shown.plan,
      result: undefined,
      notice: "Couldn't reach the server, so this wasn't cancelled yet. Press Cancel again.",
    });
  }
}

// ---------------------------------------------------------------------------
// Chats
// ---------------------------------------------------------------------------

/** What a plan that could not be cancelled had already become, as the person should hear it. */
function settledElsewhere(
  status: string | undefined,
  result: ActionResult | null | undefined,
  tried: "cancelled" | "confirmed"
): ActionResult {
  if (status === "running") {
    return {
      ok: false,
      message: `This was confirmed somewhere else and is being done, so it couldn't be ${tried} here. Open the chat again shortly to see how it went.`,
    };
  }
  // What it was saved with — done, the unknown outcome of a lost claim, or
  // left alone — is the truest thing to show.
  if (result && status !== "pending_plan") return result;
  if (status === "completed") return { ok: true, message: `This was already confirmed somewhere else and done, so it couldn't be ${tried} here.` };
  if (status === "cancelled") return { ok: true, message: CANCELLED_MESSAGE };
  return { ok: false, message: "This plan had already expired or stopped, so nothing more was done. Ask again if you still want it." };
}

/** A saved chat's messages as exchanges, newest first, as the box shows them. */
export function exchangesFromSaved(messages: SavedMessage[], chatId: string): Exchange[] {
  const pairs = new Map<string, { user?: SavedMessage; assistant?: SavedMessage }>();
  for (const message of messages) {
    const pair = pairs.get(message.clientExchangeId) ?? {};
    if (message.role === "user") pair.user = message;
    else if (message.role === "assistant") pair.assistant = message;
    pairs.set(message.clientExchangeId, pair);
  }

  const out: Exchange[] = [];
  for (const [id, { user, assistant }] of pairs) {
    if (!user) continue;
    const payload = (assistant && parseAssistantPayload(assistant.payload)) || {};
    const status = assistant?.status ?? "final";
    // A plan is only offered again while it is still waiting; once it has run,
    // been cancelled or expired, what happened is shown instead.
    const plan = (status === "pending_plan" || status === "running") && payload.plan ? (payload.plan as ActionPlan) : undefined;
    const result: ActionResult | undefined =
      payload.result ??
      (status === "cancelled" ? { ok: true, message: CANCELLED_MESSAGE } : undefined) ??
      (status === "failed" ? { ok: false, message: "This could not be done. Ask again if you still want it." } : undefined);
    const card = !!(plan || result || payload.can || payload.data);
    out.push({
      id,
      question: user.body,
      pending: false,
      answer: !card && assistant?.body ? assistant.body : null,
      topics: (payload.topics as HelpTopic[] | undefined) ?? [],
      data: payload.data,
      plan: result ? undefined : plan,
      running: status === "running" ? true : undefined,
      // Being carried out elsewhere, or cut off when a tab closed: either way
      // it settles within minutes, and opening the chat again shows how.
      notice:
        status === "running" && !result
          ? "This is being done, or was interrupted. Open the chat again in a couple of minutes to see how it went."
          : undefined,
      result,
      can: payload.can,
      fileNames: payload.fileNames,
      unread: payload.unread,
      chatId,
      messageId: assistant?.id,
    });
  }
  return out.reverse();
}

/** Starts a new chat. The one that was open stays in History. */
export function newChat() {
  session += 1;
  creating = null;
  // A new chat is a fresh try at saving, in case History has room again — or
  // a workspace has been opened since.
  historyFull = false;
  noWorkspaceOpen = false;
  set({ exchanges: [], chatId: null, problem: null, partial: false });
}

/**
 * Ties the conversation to the person signed in, and forgets it when that
 * changes. The conversation outlives page changes, and switching accounts from
 * an invitation signs out and in without reloading the tab — without this,
 * the next person would see the last one's chat and History.
 */
export function bindAssistantUser(userId: string) {
  if (state.owner === userId) return;
  // Results kept from an earlier page are sent once it is known whose they are.
  const flush = () => void flushUnrecordedResults(userId);
  if (state.owner === null) {
    set({ owner: userId });
    flush();
    return;
  }
  session += 1;
  scope += 1;
  creating = null;
  historyFull = false;
  noWorkspaceOpen = false;
  confirmed.clear();
  unsure.clear();
  saving.clear();
  set({ ...EMPTY, owner: userId });
  flush();
}

/**
 * Whether `userId` may see what the assistant holds: not in the moment between
 * a different person signing in and `bindAssistantUser` running. A store nobody
 * has claimed yet holds nothing to hide.
 */
export function isMine(current: AssistantState, userId: string | undefined): boolean {
  return !userId || current.owner === null || current.owner === userId;
}

/** Loads History. */
export async function loadChats(): Promise<void> {
  const listing = scope;
  listCalls += 1;
  const call = listCalls;
  set({ listing: true, problem: null });
  const chats = await listChats();
  // Another workspace or person since it was asked for: not their History.
  // The spinner stays while a newer list is still on its way.
  if (scope !== listing) {
    // Asked for by History, which is still waiting: read again for the
    // workspace or person there is now, rather than leave it blank.
    if (listCalls === call) await loadChats();
    return;
  }
  set(
    chats
      ? // A list read before a delete landed still has that chat in it.
        { listing: false, chats: chats.filter((chat) => !deleting.has(chat.id) && !(call <= (deleted.get(chat.id) ?? 0))) }
      : { listing: false, problem: "Couldn't load your chats. Check the connection and try again." }
  );
}

/** Opens a saved chat in the box. */
export async function openChat(id: string): Promise<boolean> {
  // Already open, so nothing to fetch — unless a plan in it was still being
  // carried out when it was read, when opening it again is how to see how it
  // went. One being confirmed in this tab is left to finish here.
  const waiting = state.exchanges.some((exchange) => exchange.running && !confirmed.has(exchange.id));
  if (id === state.chatId && !waiting) return true;
  // The chat on screen — and one still being created for it — stays the open
  // one until this one has actually loaded: a question asked meanwhile goes
  // to it, rather than starting yet another chat.
  opening += 1;
  openCalls += 1;
  const mine = session;
  const turn = opening;
  const call = openCalls;
  const current = () => session === mine && opening === turn;
  set({ loading: true, problem: null });

  // The newest page is shown as soon as it arrives; earlier ones are read
  // after it and added at the top, so a long chat opens at once.
  const shown: { in: number | null } = { in: null };
  const messages = await loadChat(id, (newest) => {
    if (!current()) return;
    const fresh = exchangesFromSaved(newest, id);
    // The chat already open, read again to see how a plan went: what the
    // server has replaces what is on screen, but nothing only this tab has —
    // a question still being answered, one that could not be saved, a plan
    // being confirmed here — is lost.
    const exchanges = id === state.chatId ? mergeReloaded(state.exchanges, fresh) : fresh;
    session += 1;
    creating = null;
    shown.in = session;
    set({ loading: false, chatId: id, exchanges, partial: false });
  });

  if (shown.in === null) {
    if (!current()) {
      // Overtaken by a new chat, a question, or another chat opened. The
      // spinner stops unless a newer open is still loading.
      if (openCalls === call) set({ loading: false });
      return false;
    }
    if (messages === "gone") {
      set({ loading: false, problem: "That chat was deleted.", chats: state.chats?.filter((chat) => chat.id !== id) ?? null });
      return false;
    }
    set({ loading: false, problem: "Couldn't open that chat. Try again." });
    return false;
  }

  // Earlier pages, behind what is on screen — including anything asked since
  // the newest page was shown — unless another chat has been opened.
  if (messages && typeof messages === "object" && session === shown.in && state.chatId === id) {
    const whole = exchangesFromSaved(messages.messages, id);
    const full = new Map(whole.map((exchange) => [exchange.id, exchange]));
    const have = new Set(state.exchanges.map((exchange) => exchange.id));
    // A question whose answer was on the next page back showed with no
    // answer; now that both are here, it is shown whole.
    const mended = state.exchanges.map((exchange) => {
      const complete = full.get(exchange.id);
      return !exchange.messageId && !exchange.pending && complete?.messageId ? complete : exchange;
    });
    const earlier = whole.filter((exchange) => !have.has(exchange.id));
    set({
      exchanges: [...mended, ...earlier],
      partial: messages.partial,
      ...(messages.partial ? { problem: "Couldn't load the start of this chat. Open it again to see all of it." } : {}),
    });
  }
  return true;
}

/**
 * An open chat read again: the server's copy of each exchange, in place,
 * except where this tab knows more — one being confirmed here, still being
 * answered, or never saved. Exchanges new to this tab go on top.
 */
function mergeReloaded(local: Exchange[], fresh: Exchange[]): Exchange[] {
  const byId = new Map(fresh.map((exchange) => [exchange.id, exchange]));
  const mine = (exchange: Exchange) =>
    confirmed.has(exchange.id) || exchange.pending || !exchange.messageId || !!exchange.unsaved;
  const kept = local.map((exchange) => (!mine(exchange) && byId.get(exchange.id)) || exchange);
  const onScreen = new Set(local.map((exchange) => exchange.id));
  return [...fresh.filter((exchange) => !onScreen.has(exchange.id)), ...kept];
}

/** Deletes a saved chat. If it is the one open, the box starts a new chat. */
export async function deleteChat(id: string): Promise<void> {
  const before = state.chats;
  deleting.add(id);
  set({ chats: before?.filter((chat) => chat.id !== id) ?? null, problem: null });
  const removed = await removeChat(id);
  deleting.delete(id);
  if (removed) deleted.set(id, listCalls);
  if (!removed) {
    // Still there, so the conversation on screen stays as it was too.
    set({ chats: before, problem: "Couldn't delete that chat. Try again." });
    return;
  }
  // Gone: if it was the one open, the box starts a new chat.
  if (state.chatId === id) newChat();
  // One fewer chat: the next question may be saved again.
  historyFull = false;
}
