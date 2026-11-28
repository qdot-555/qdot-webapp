/**
 * The saved-chat routes, as the ask box calls them.
 *
 * Kept apart from the box's answering so the two can be tested apart: what the
 * box says to a question does not depend on whether the chat could be saved.
 * Every call reports failure as a value and never throws.
 */

import {
  HISTORY_FULL,
  MAX_MESSAGES_PAGE,
  NO_WORKSPACE,
  type AssistantPayload,
} from "@/lib/assistant/payload";

const BASE = "/api/assistant/conversations";

export interface SavedChat {
  id: string;
  title: string | null;
  updatedAt: string;
}

export interface SavedMessage {
  id: string;
  role: string;
  body: string;
  payload: unknown;
  status: string;
  clientExchangeId: string;
}

async function call(url: string, init?: RequestInit): Promise<Response | null> {
  try {
    return await fetch(url, init);
  } catch {
    return null;
  }
}

async function body<T>(response: Response): Promise<T | null> {
  return (await response.json().catch(() => null)) as T | null;
}

const post = (data?: unknown): RequestInit =>
  data === undefined
    ? { method: "POST" }
    : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) };

/**
 * Starts a chat in the active workspace. "full" when the person already has as
 * many saved chats as the server keeps, so they can be told to delete some;
 * "no-workspace" when none is open, so there is nowhere to keep one.
 */
export async function createChat(): Promise<SavedChat | "full" | "no-workspace" | null> {
  const response = await call(BASE, post());
  if (response?.status === 400) {
    const reply = await body<{ code?: string }>(response);
    if (reply?.code === HISTORY_FULL) return "full";
    if (reply?.code === NO_WORKSPACE) return "no-workspace";
  }
  if (!response?.ok) return null;
  return (await body<{ conversation?: SavedChat }>(response))?.conversation ?? null;
}

/**
 * Writes one question and its answer: the answer's message id, or the HTTP
 * status it was refused with (0 when the server was not reached), so a caller
 * can tell a deleted chat (404) from a dropped connection.
 */
export async function saveExchange(
  chatId: string,
  exchange: { clientExchangeId: string; userBody: string; assistantBody: string; payload: AssistantPayload; status: string }
): Promise<{ id: string } | { status: number; noWorkspace?: boolean }> {
  const response = await call(`${BASE}/${chatId}/messages`, post(exchange));
  if (!response) return { status: 0 };
  if (response.status === 409) {
    const reply = await body<{ code?: string }>(response);
    return { status: 409, noWorkspace: reply?.code === NO_WORKSPACE };
  }
  if (!response.ok) return { status: response.status };
  const id = (await body<{ assistantMessage?: { id: string } }>(response))?.assistantMessage?.id;
  return id ? { id } : { status: 0 };
}

/** Enough for any chat a person would scroll through; stops a runaway loop. */
const MAX_PAGES = 20;

/**
 * The person's chats in this workspace, most recently used first. One request
 * holds all of them — the server lists as many as a workspace may keep — so
 * History can show, search and delete every one. Null when they could not be
 * read.
 */
export async function listChats(): Promise<SavedChat[] | null> {
  const response = await call(BASE);
  if (!response?.ok) return null;
  const chats = (await body<{ conversations?: SavedChat[] }>(response))?.conversations ?? [];
  return chats.map(({ id, title, updatedAt }) => ({ id, title, updatedAt }));
}

/**
 * A chat's messages, oldest first; "gone" when it no longer exists. The server
 * sends the newest page first, so earlier pages are fetched until the start —
 * a long chat reopened, or shared, is the whole chat. `partial` when an earlier
 * page could not be read, so what came back is only the chat's latest part.
 */
export async function loadChat(
  chatId: string,
  /** Called with the newest page as soon as it arrives, before the rest are read. */
  onNewest?: (messages: SavedMessage[]) => void
): Promise<{ messages: SavedMessage[]; partial: boolean } | "gone" | null> {
  let all: SavedMessage[] = [];
  let before: string | undefined;
  let reachedStart = false;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const query = before ? `?before=${encodeURIComponent(before)}` : "";
    const response = await call(`${BASE}/${chatId}/messages${query}`);
    if (response?.status === 404) return page === 0 ? "gone" : { messages: all, partial: true };
    if (!response?.ok) return page === 0 ? null : { messages: all, partial: true };
    const messages = (await body<{ messages?: SavedMessage[] }>(response))?.messages ?? [];
    if (page === 0) onNewest?.(messages);
    const seen = new Set(all.map((message) => message.id));
    const fresh = messages.filter((message) => !seen.has(message.id));
    all = [...fresh, ...all];
    if (messages.length < MAX_MESSAGES_PAGE || fresh.length === 0) {
      reachedStart = true;
      break;
    }
    before = all[0].id;
  }
  // Stopped at the page cap with pages still to come: only the latest part.
  return { messages: all, partial: !reachedStart };
}

export async function removeChat(chatId: string): Promise<boolean> {
  const response = await call(`${BASE}/${chatId}`, { method: "DELETE" });
  return !!response && (response.ok || response.status === 404);
}

/**
 * Claims a saved plan before running it. Only one claim succeeds, so the plan
 * runs once however many tabs press Confirm.
 */
export async function claimPlan(
  chatId: string,
  messageId: string
): Promise<
  | { ok: true }
  | { ok: false; status: number; error?: string; message?: string; now?: PlanNow }
> {
  const response = await call(`${BASE}/${chatId}/messages/${messageId}/confirm`, post());
  if (!response) return { ok: false, status: 0 };
  if (response.ok) return { ok: true };
  const reply = await body<{ error?: string; message?: unknown }>(response);
  // A refusal says why in words (`message` a string), or, when the plan is no
  // longer waiting, sends the row as it now is.
  const row =
    reply?.message && typeof reply.message === "object"
      ? (reply.message as { status?: unknown; payload?: { result?: AssistantPayload["result"] } | null })
      : null;
  return {
    ok: false,
    status: response.status,
    error: reply?.error,
    message: typeof reply?.message === "string" ? reply.message : undefined,
    now: row ? { status: typeof row.status === "string" ? row.status : undefined, result: row.payload?.result ?? null } : undefined,
  };
}

/** What a plan had become on the server when it could not be confirmed or cancelled. */
export type PlanNow = { status?: string; result?: AssistantPayload["result"] | null };

/** Records what happened once a claimed plan has run. */
export async function completePlan(
  chatId: string,
  messageId: string,
  result: { ok: boolean; message: string; href?: string; linkLabel?: string }
): Promise<number> {
  const response = await call(`${BASE}/${chatId}/messages/${messageId}/confirm`, post({ result }));
  // The status, or 0 when the server was not reached.
  return response?.status ?? 0;
}

/**
 * Records a cancel: the HTTP status (0 when the server was not reached), and
 * when it was refused because the plan is no longer waiting, what it became —
 * `status` and the result it was saved with, if any.
 */
export async function cancelSavedPlan(
  chatId: string,
  messageId: string
): Promise<{ status: number; now?: PlanNow }> {
  const response = await call(`${BASE}/${chatId}/messages/${messageId}/cancel`, post());
  if (!response) return { status: 0 };
  if (response.status !== 409) return { status: response.status };
  const reply = await body<{ status?: string; result?: AssistantPayload["result"] | null }>(response);
  return { status: 409, now: { status: reply?.status, result: reply?.result } };
}
