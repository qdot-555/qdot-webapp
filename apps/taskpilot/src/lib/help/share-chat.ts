/**
 * Sharing an Ask chat in Messages.
 *
 * The chat is sent as one plain message — questions and answers, oldest first —
 * to a teammate or a group the person is already in. It goes through the
 * Messages routes, so who may message whom is decided where it always is, and
 * the person receiving it reads it like any other message. Nothing else is
 * shared: not the chat itself, and not the files that were attached, which are
 * named only.
 *
 * Customer conversations are not offered. An Ask chat can hold the workspace's
 * own figures — who owes what, this month's sales — that are not for customers,
 * and pasting it to one by mistake cannot be taken back.
 *
 * Outside TaskPilot — WhatsApp, email, the device's own share sheet, the
 * clipboard or a text file — the same text goes wherever the person sends it.
 * That is their choice to make, so the screen says plainly that it is leaving
 * the app; the links below only open the app with the text filled in, and
 * nothing is sent until the person presses send there.
 */

import { API } from "@/lib/api-paths";
import type { Exchange } from "@/lib/help/use-help-assistant";
import { MAX_MESSAGE_BODY } from "@/lib/chat/rules";

/** What a Messages message takes. */
export const MAX_SHARE_LENGTH = MAX_MESSAGE_BODY;

/** One answer as plain text: prose as it was, a card as its title and lines. */
function answerText(exchange: Exchange): string {
  if (exchange.result) return exchange.result.message;
  if (exchange.plan) {
    return [
      `${exchange.plan.title} (not confirmed)`,
      ...exchange.plan.rows.map((row) => `  ${row.label}: ${row.value}`),
    ].join("\n");
  }
  if (exchange.data) {
    return [exchange.data.title, ...exchange.data.rows.map((row) => `  ${row.label}: ${row.value}`)].join("\n");
  }
  if (exchange.can) return exchange.can.lead;
  if (exchange.answer) return exchange.answer;
  if (exchange.topics.length) return exchange.topics.map((topic) => `${topic.question} — ${topic.answer}`).join("\n");
  return "No answer.";
}

/**
 * The chat as one message, oldest question first, within `max` characters. A
 * chat too long for one message keeps its latest questions and says how many
 * earlier ones were left out, because the end of a chat is usually its point.
 */
export function chatTranscript(
  exchanges: Exchange[],
  title: string | null,
  max = MAX_SHARE_LENGTH,
  /** True when the chat's start could not be loaded, so the reader knows. */
  incomplete = false
): string {
  const heading =
    `Ask TaskPilot chat${title?.trim() ? `: ${title.trim()}` : ""}` +
    (incomplete ? "\n(The start of this chat couldn't be loaded, so earlier questions are missing.)" : "");
  const blocks = exchanges
    .filter((exchange) => !exchange.pending)
    .map((exchange) => {
      const files = exchange.fileNames?.length ? `\n(attached: ${exchange.fileNames.join(", ")})` : "";
      return `Q: ${exchange.question}${files}\nA: ${answerText(exchange)}`;
    })
    // Exchanges are held newest first; a transcript reads oldest first.
    .reverse();

  const SEP = "\n\n";
  const note = (left: number) => (left ? `(${left} earlier question${left === 1 ? "" : "s"} left out)` : "");
  // The length is kept as a running sum, so dropping the oldest block is a
  // subtraction rather than building the whole text again.
  let start = 0;
  let body = blocks.reduce((sum, block) => sum + SEP.length + block.length, 0);
  const length = () => heading.length + (start ? SEP.length + note(start).length : 0) + body;
  while (blocks.length - start > 1 && length() > max) {
    body -= SEP.length + blocks[start].length;
    start += 1;
  }
  const text = [heading, ...(start ? [note(start)] : []), ...blocks.slice(start)].join(SEP);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Somewhere a chat can be sent: a conversation already open, or a teammate to start one with. */
export interface ShareTarget {
  key: string;
  label: string;
  detail: string;
  threadId?: string;
  userId?: string;
}

interface Thread {
  id: string;
  kind: "dm" | "group" | "customer";
  title: string | null;
  participants: { userId: string; participantKind: string; displayName: string | null }[];
}

interface Member {
  userId: string;
  email?: string | null;
  displayName?: string | null;
  status?: string | null;
}

export type ShareTargets =
  | { ok: true; orgId: string; targets: ShareTarget[] }
  | { ok: false; message: string };

/** Where the person can send a chat in the active organization. */
export async function loadShareTargets(me: string): Promise<ShareTargets> {
  try {
    const inbox = await fetch("/api/chat/threads");
    if (inbox.status === 404 || inbox.status === 403) {
      return { ok: false, message: "Messages is not turned on here." };
    }
    if (!inbox.ok) throw new Error(String(inbox.status));
    const data = (await inbox.json()) as {
      threads?: Thread[];
      meta?: { activeOrgId?: string | null; isStaff?: boolean; canCreate?: boolean };
    };
    const orgId = data.meta?.activeOrgId;
    if (!orgId || !data.meta?.isStaff) {
      return { ok: false, message: "Messages works in an organization workspace. Switch to one to share this chat." };
    }

    const threads = (data.threads ?? []).filter((thread) => thread.kind !== "customer");
    const others = (thread: Thread) => thread.participants.filter((p) => p.userId !== me);
    const targets: ShareTarget[] = threads.map((thread) =>
      thread.kind === "group"
        ? {
            key: thread.id,
            label: thread.title?.trim() || "Group",
            detail: `Group · ${thread.participants.length} people`,
            threadId: thread.id,
          }
        : {
            key: thread.id,
            label: others(thread)[0]?.displayName?.trim() || "Teammate",
            detail: "Direct message",
            threadId: thread.id,
          }
    );

    // Teammates with no conversation yet, for those allowed to start one.
    if (data.meta.canCreate) {
      const inDm = new Set(
        threads.filter((thread) => thread.kind === "dm").flatMap((thread) => others(thread).map((p) => p.userId))
      );
      for (const member of await allMembers(orgId)) {
        if (member.userId === me || inDm.has(member.userId) || (member.status && member.status !== "active")) continue;
        targets.push({
          key: `user:${member.userId}`,
          label: member.displayName?.trim() || member.email || "Teammate",
          detail: member.email && member.displayName ? member.email : "New message",
          userId: member.userId,
        });
      }
    }
    return { ok: true, orgId, targets };
  } catch {
    return { ok: false, message: "Couldn't load your conversations. Check the connection and try again." };
  }
}

/** The server's largest page of members. */
const MEMBERS_PAGE = 100;
/** Pages read at most: 2,000 teammates, enough for any org this is used in. */
const MAX_MEMBER_PAGES = 20;

/**
 * Every member of the org, page by page — not just the first page, so in a
 * large org nobody is left out of who the chat can be sent to. What was read
 * before a page failed is kept.
 */
async function allMembers(orgId: string): Promise<Member[]> {
  const all: Member[] = [];
  for (let page = 1; page <= MAX_MEMBER_PAGES; page += 1) {
    const response = await fetch(`${API.ORG_MEMBERS(orgId)}?perPage=${MEMBERS_PAGE}&page=${page}`);
    if (!response.ok) break;
    const { members = [], pagination } = (await response.json()) as {
      members?: Member[];
      pagination?: { totalPages?: number };
    };
    all.push(...members);
    if (members.length < MEMBERS_PAGE || page >= (pagination?.totalPages ?? page)) break;
  }
  return all;
}
/** Sends the chat, starting a direct message first when there is none. */
export async function sendShare(orgId: string, target: ShareTarget, text: string): Promise<{ ok: boolean; message: string }> {
  try {
    let threadId = target.threadId;
    if (!threadId && target.userId) {
      const created = await fetch("/api/chat/threads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind: "dm", orgId, otherUserId: target.userId }),
      });
      if (!created.ok) {
        return { ok: false, message: created.status === 403 ? "You can't start a conversation here." : "Couldn't start the conversation. Try again." };
      }
      threadId = ((await created.json()) as { thread?: { id: string } }).thread?.id;
    }
    if (!threadId) return { ok: false, message: "Couldn't start the conversation. Try again." };

    const sent = await fetch(`/api/chat/threads/${threadId}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: text }),
    });
    if (!sent.ok) {
      return { ok: false, message: sent.status === 429 ? "Too many messages just now. Wait a minute and try again." : "Couldn't send it. Try again." };
    }
    return { ok: true, message: `Sent to ${target.label}. It's in Messages.` };
  } catch {
    return { ok: false, message: "Couldn't reach the server. Check the connection and try again." };
  }
}

// ---------------------------------------------------------------------------
// Outside TaskPilot
// ---------------------------------------------------------------------------

/**
 * How long a share link's text may be once encoded. Mail apps on Windows stop
 * reading a mailto: link at about 2,000 characters, and wa.me is no more
 * reliable, while ₹ and Indian scripts take nine encoded characters each.
 */
export const LINK_BUDGET = 1800;

/**
 * The transcript for a WhatsApp or email link: the newest questions that fit
 * the link once encoded, with the earlier ones counted as left out. The full
 * chat is what Copy and Download give.
 */
export function linkTranscript(
  exchanges: Exchange[],
  title: string | null,
  budget = LINK_BUDGET,
  incomplete = false
): string {
  let max = MAX_SHARE_LENGTH;
  let text = chatTranscript(exchanges, title, max, incomplete);
  while (encodeURIComponent(text).length > budget && max > 100) {
    max = Math.floor(max * 0.8);
    text = chatTranscript(exchanges, title, max, incomplete);
  }
  return text;
}

/**
 * WhatsApp's own share link: opens the app on a phone or desktop, or WhatsApp
 * Web, with the text ready and the person choosing who it goes to.
 */
export function whatsappLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** The person's mail app, with the chat as the message. */
export function emailLink(subject: string, text: string): string {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
}

/** A file name for the chat: "ask-taskpilot-who-owes-me-money-2026-11-23.txt". */
export function chatFileName(title: string | null, today = new Date()): string {
  const slug = (title ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  const date = today.toISOString().slice(0, 10);
  return `ask-taskpilot${slug ? `-${slug}` : ""}-${date}.txt`;
}
