"use client";

/**
 * Ask / confirm / cancel logic for Ask TaskPilot, extracted from HomeAssistant.
 * Persists settled exchanges; Confirm is disabled until the assistant messageId exists.
 */

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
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
import type { HelpTopic } from "@/lib/help/types";
import { toPayload, type Attachment } from "@/lib/help/attachments";
import {
  parseAssistantPayload,
  type AssistantPayload,
} from "@/lib/assistant/payload";
import type { ActionPlan as PlanType } from "@/lib/help/run-action";

export interface Exchange {
  /** clientExchangeId (uuid) */
  id: string;
  question: string;
  pending: boolean;
  answer: string | null;
  topics: HelpTopic[];
  data?: DataAnswer;
  plan?: ActionPlan;
  running?: boolean;
  result?: ActionResult;
  can?: Capabilities;
  fileNames?: string[];
  unread?: boolean;
  /** DB id of the assistant message — required before Confirm */
  messageId?: string;
  /** Persist in flight */
  saving?: boolean;
  status?: string;
}

interface AskResponse {
  ok?: boolean;
  answer?: string | null;
  topics?: HelpTopic[];
  readFiles?: boolean;
}

function newId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `ex-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function payloadFromExchange(ex: Exchange): AssistantPayload {
  return {
    topics: ex.topics.length ? ex.topics : undefined,
    plan: ex.plan,
    result: ex.result,
    can: ex.can,
    data: ex.data,
    fileNames: ex.fileNames,
    unread: ex.unread,
  };
}

function assistantBodyFromExchange(ex: Exchange): string {
  if (ex.answer) return ex.answer;
  if (ex.plan) return ex.plan.title;
  if (ex.result) return ex.result.message;
  if (ex.can) return ex.can.lead;
  if (ex.data) return ex.data.title;
  if (ex.topics.length) return ex.topics.map((t) => t.question).join("; ");
  return "";
}

export function exchangesFromMessages(
  messages: Array<{
    id: string;
    role: string;
    body: string;
    payload: unknown;
    status: string;
    clientExchangeId: string;
  }>
): Exchange[] {
  const byExchange = new Map<string, { user?: (typeof messages)[0]; assistant?: (typeof messages)[0] }>();
  for (const m of messages) {
    const slot = byExchange.get(m.clientExchangeId) ?? {};
    if (m.role === "user") slot.user = m;
    else slot.assistant = m;
    byExchange.set(m.clientExchangeId, slot);
  }

  const out: Exchange[] = [];
  for (const [id, pair] of byExchange) {
    if (!pair.user) continue;
    const payload = pair.assistant
      ? parseAssistantPayload(pair.assistant.payload)
      : null;
    const status = pair.assistant?.status ?? "final";
    const plan =
      status === "pending_plan" && payload?.plan
        ? (payload.plan as PlanType)
        : undefined;
    const result =
      payload?.result ??
      (status === "failed"
        ? {
            ok: false,
            message: "This action could not be completed. Ask again if you still want it.",
          }
        : undefined);

    out.push({
      id,
      question: pair.user.body,
      pending: false,
      answer: pair.assistant?.body && !plan && !result && !payload?.can && !payload?.data
        ? pair.assistant.body
        : payload?.plan || payload?.result || payload?.can || payload?.data
          ? null
          : pair.assistant?.body ?? null,
      topics: (payload?.topics as HelpTopic[]) ?? [],
      data: payload?.data as DataAnswer | undefined,
      plan,
      result,
      can: payload?.can as Capabilities | undefined,
      fileNames: payload?.fileNames,
      unread: payload?.unread,
      messageId: pair.assistant?.id,
      status,
    });
  }

  // Chronological: messages already ordered oldest→newest; preserve insertion order of map (ES6)
  return out;
}

export function useAssistantChat(opts: {
  name?: string;
  conversationId: string | null;
  workspaceId: string | null;
}) {
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const confirmed = useRef(new Set<string>());

  const update = useCallback((id: string, changes: Partial<Exchange>) => {
    setExchanges((current) =>
      current.map((ex) => (ex.id === id ? { ...ex, ...changes } : ex))
    );
  }, []);

  const persistExchange = useCallback(
    async (ex: Exchange) => {
      if (!opts.conversationId) return null;
      update(ex.id, { saving: true });
      try {
        const status =
          ex.plan && !ex.result
            ? "pending_plan"
            : ex.result
              ? ex.result.ok
                ? "completed"
                : "failed"
              : "final";

        const res = await fetch(
          `/api/assistant/conversations/${opts.conversationId}/messages`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              clientExchangeId: ex.id,
              userBody: ex.question,
              assistantBody: assistantBodyFromExchange(ex),
              payload: payloadFromExchange(ex),
              status: ex.plan && !ex.result ? "pending_plan" : status,
            }),
          }
        );
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as {
          ok?: boolean;
          assistantMessage?: { id: string };
        };
        const messageId = data.assistantMessage?.id;
        update(ex.id, { saving: false, messageId });
        return messageId ?? null;
      } catch {
        update(ex.id, { saving: false });
        toast.error("Couldn’t save this chat");
        return null;
      }
    },
    [opts.conversationId, update]
  );

  const confirm = useCallback(
    async (id: string, plan: ActionPlan) => {
      if (confirmed.current.has(id)) return;
      const ex = exchanges.find((e) => e.id === id);
      if (!ex?.messageId || !opts.conversationId) return;
      if (ex.saving) return;

      confirmed.current.add(id);
      update(id, { running: true });

      let claimRes: Response;
      try {
        claimRes = await fetch(
          `/api/assistant/conversations/${opts.conversationId}/messages/${ex.messageId}/confirm`,
          { method: "POST" }
        );
      } catch {
        // Offline or cut off. If the claim never reached the server, trying
        // again runs it; if it did, the server refuses a second claim, so the
        // plan can never run twice.
        confirmed.current.delete(id);
        update(id, { running: false });
        toast.error("Couldn’t start this action");
        return;
      }

      if (claimRes.status === 409) {
        const data = (await claimRes.json()) as {
          error?: string;
          message?: string;
        };
        if (data.error === "workspace_mismatch") {
          update(id, {
            running: false,
            plan: undefined,
            result: {
              ok: false,
              message:
                data.message ??
                "This plan was made in a different workspace. Ask again.",
            },
          });
          return;
        }
      }

      if (claimRes.status === 410) {
        update(id, {
          running: false,
          plan: undefined,
          result: {
            ok: false,
            message: "This plan expired. Ask again if you still want it done.",
          },
        });
        return;
      }

      if (!claimRes.ok) {
        confirmed.current.delete(id);
        update(id, { running: false });
        toast.error("Couldn’t start this action");
        return;
      }

      const result = await runPlan(plan);

      // The action is done either way, so its result is shown even when saving
      // it to the conversation fails.
      await fetch(
        `/api/assistant/conversations/${opts.conversationId}/messages/${ex.messageId}/confirm`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ result }),
        }
      ).catch(() => undefined);

      update(id, { running: false, plan: undefined, result });
    },
    [exchanges, opts.conversationId, update]
  );

  const cancel = useCallback(
    async (id: string) => {
      const ex = exchanges.find((e) => e.id === id);
      if (ex?.messageId && opts.conversationId) {
        await fetch(
          `/api/assistant/conversations/${opts.conversationId}/messages/${ex.messageId}/cancel`,
          { method: "POST" }
        );
      }
      update(id, {
        plan: undefined,
        result: { ok: true, message: "Left alone — nothing was created." },
      });
    },
    [exchanges, opts.conversationId, update]
  );

  const ask = useCallback(
    async (question: string) => {
      const trimmed = question.trim();
      if (!trimmed) return;

      const id = newId();
      const sent = files;
      const hasFiles = sent.length > 0;
      const hello =
        !hasFiles && isGreeting(trimmed) ? greetingReply(opts.name) : null;
      const can =
        !hasFiles && !hello && isCapabilityQuestion(trimmed)
          ? capabilities()
          : undefined;
      // Billing first: "create invoice for …" and "show INV/26-27/0004" are about
      // this workspace's billing, not the buyer's own shop orders.
      const invoice =
        hasFiles || hello || can ? null : parseInvoiceRequest(trimmed);
      const billing =
        hasFiles || hello || can || invoice ? null : billingQuestion(trimmed);
      const data =
        hasFiles || hello || can || invoice || billing
          ? undefined
          : answerAboutOrders(trimmed, readOrders()) ?? undefined;
      const wanted =
        invoice ??
        (hasFiles || hello || can || data || billing ? null : parseAction(trimmed));
      const settled = !!hello || !!can || !!data;

      const base: Exchange = {
        id,
        question: trimmed,
        pending: !settled,
        answer: hello,
        topics: [],
        can,
        data,
        ...(hasFiles ? { fileNames: sent.map((f) => f.name) } : {}),
      };

      setExchanges((current) => [...current, base]);
      setQuery("");
      setFiles([]);
      setFileProblem(null);

      if (settled) {
        void persistExchange(base);
        return;
      }

      if (billing) {
        const figures = await answerBilling(billing);
        const answered: Exchange = { ...base, pending: false, data: figures };
        update(id, { pending: false, data: figures });
        void persistExchange(answered);
        return;
      }

      if (wanted) {
        const planned = await planAction(wanted);
        if (isProblem(planned)) {
          const failed: Exchange = {
            ...base,
            pending: false,
            result: {
              ok: false,
              message: planned.problem,
              href: planned.href,
              linkLabel: planned.linkLabel,
            },
          };
          update(id, {
            pending: false,
            result: failed.result,
          });
          void persistExchange(failed);
        } else {
          const withPlan: Exchange = {
            ...base,
            pending: false,
            plan: planned,
          };
          update(id, { pending: false, plan: planned });
          void persistExchange(withPlan);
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
        const next: Exchange = {
          ...base,
          pending: false,
          answer: data.answer ?? null,
          topics: data.topics ?? [],
          unread: data.readFiles === false,
        };
        update(id, {
          pending: false,
          answer: next.answer,
          topics: next.topics,
          unread: next.unread,
        });
        void persistExchange(next);
      } catch {
        const fallback: Exchange = {
          ...base,
          pending: false,
          answer: null,
          topics: searchHelp(trimmed),
          unread: hasFiles,
        };
        update(id, {
          pending: false,
          answer: null,
          topics: fallback.topics,
          unread: hasFiles,
        });
        void persistExchange(fallback);
      }
    },
    [files, opts.name, persistExchange, update]
  );

  return {
    query,
    setQuery,
    files,
    setFiles,
    fileProblem,
    setFileProblem,
    exchanges,
    setExchanges,
    ask,
    confirm,
    cancel,
    update,
  };
}
