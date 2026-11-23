/**
 * The saved-chat routes, as the ask box calls them.
 *
 * Kept apart from the box's answering so the two can be tested apart: what the
 * box says to a question does not depend on whether the chat could be saved.
 * Every call reports failure as a value and never throws.
 */

import type { AssistantPayload } from "@/lib/assistant/payload";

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

/** Starts a chat in the active workspace. */
export async function createChat(): Promise<SavedChat | null> {
  const response = await call(BASE, post());
  if (!response?.ok) return null;
  return (await body<{ conversation?: SavedChat }>(response))?.conversation ?? null;
}

/** Writes one question and its answer. Returns the answer's message id. */
export async function saveExchange(
  chatId: string,
  exchange: { clientExchangeId: string; userBody: string; assistantBody: string; payload: AssistantPayload; status: string }
): Promise<string | null> {
  const response = await call(`${BASE}/${chatId}/messages`, post(exchange));
  if (!response?.ok) return null;
  return (await body<{ assistantMessage?: { id: string } }>(response))?.assistantMessage?.id ?? null;
}

/** The person's chats, newest first. Null when they could not be read. */
export async function listChats(): Promise<SavedChat[] | null> {
  const response = await call(BASE);
  if (!response?.ok) return null;
  const chats = (await body<{ conversations?: SavedChat[] }>(response))?.conversations ?? [];
  return chats.map(({ id, title, updatedAt }) => ({ id, title, updatedAt }));
}

/** A chat's messages, oldest first; "gone" when it no longer exists. */
export async function loadChat(chatId: string): Promise<SavedMessage[] | "gone" | null> {
  const response = await call(`${BASE}/${chatId}/messages`);
  if (response?.status === 404) return "gone";
  if (!response?.ok) return null;
  return (await body<{ messages?: SavedMessage[] }>(response))?.messages ?? [];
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
): Promise<{ ok: true } | { ok: false; status: number; error?: string; message?: string }> {
  const response = await call(`${BASE}/${chatId}/messages/${messageId}/confirm`, post());
  if (!response) return { ok: false, status: 0 };
  if (response.ok) return { ok: true };
  const reply = await body<{ error?: string; message?: unknown }>(response);
  return {
    ok: false,
    status: response.status,
    error: reply?.error,
    message: typeof reply?.message === "string" ? reply.message : undefined,
  };
}

/** Records what happened once a claimed plan has run. */
export async function completePlan(
  chatId: string,
  messageId: string,
  result: { ok: boolean; message: string; href?: string; linkLabel?: string }
): Promise<void> {
  await call(`${BASE}/${chatId}/messages/${messageId}/confirm`, post({ result }));
}

export async function cancelSavedPlan(chatId: string, messageId: string): Promise<void> {
  await call(`${BASE}/${chatId}/messages/${messageId}/cancel`, post());
}
