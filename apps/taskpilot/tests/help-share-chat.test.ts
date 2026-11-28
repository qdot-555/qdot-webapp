import { afterEach, describe, expect, it, vi } from "vitest";
import { chatFileName, chatTranscript, emailLink, LINK_BUDGET, linkTranscript, loadShareTargets, sendShare, whatsappLink } from "@/lib/help/share-chat";
import type { Exchange } from "@/lib/help/use-help-assistant";

const exchange = (id: string, question: string, rest: Partial<Exchange> = {}): Exchange => ({
  id,
  question,
  pending: false,
  answer: null,
  topics: [],
  ...rest,
});

// Held newest first, as the store holds them.
const CHAT: Exchange[] = [
  exchange("3", "make a board called Site Work", {
    plan: { kind: "create-board", name: "Site Work", title: "Make a board", rows: [{ label: "Name", value: "Site Work" }], note: "", confirmLabel: "Create" },
  }),
  exchange("2", "who owes me money?", {
    data: { title: "Unpaid invoices", rows: [{ label: "Ravi Traders", value: "₹5,310" }], note: "" },
  }),
  exchange("1", "how do I add a task", { answer: "Open a board and press Add task.", fileNames: ["bill.png"] }),
];

describe("a chat as a message", () => {
  it("reads oldest first, with figures and plans written out", () => {
    expect(chatTranscript(CHAT, "how do I add a task")).toBe(
      [
        "Ask TaskPilot chat: how do I add a task",
        "Q: how do I add a task\n(attached: bill.png)\nA: Open a board and press Add task.",
        "Q: who owes me money?\nA: Unpaid invoices\n  Ravi Traders: ₹5,310",
        "Q: make a board called Site Work\nA: Make a board (not confirmed)\n  Name: Site Work",
      ].join("\n\n")
    );
  });

  it("leaves out a question still waiting for its answer", () => {
    expect(chatTranscript([exchange("9", "still thinking", { pending: true }), ...CHAT], null)).not.toContain("still thinking");
  });

  it("keeps the latest questions when the chat is too long for one message, and says so", () => {
    const long = Array.from({ length: 40 }, (_, i) => exchange(String(i), `question ${i}`, { answer: "x".repeat(200) }));
    const text = chatTranscript(long, null, 2000);
    expect(text.length).toBeLessThanOrEqual(2000);
    expect(text).toContain("question 0"); // newest, held first
    expect(text).not.toContain("question 39");
    expect(text).toMatch(/\(\d+ earlier questions left out\)/);
  });
});

describe("where a chat can be sent", () => {
  afterEach(() => vi.unstubAllGlobals());

  const inbox = {
    meta: { activeOrgId: "org", isStaff: true, canCreate: true },
    threads: [
      { id: "t-dm", kind: "dm", title: null, participants: [{ userId: "me", participantKind: "staff", displayName: "Me" }, { userId: "ravi", participantKind: "staff", displayName: "Ravi" }] },
      { id: "t-group", kind: "group", title: "Site team", participants: [{ userId: "me" }, { userId: "a" }, { userId: "b" }] },
      { id: "t-cust", kind: "customer", title: "Ravi Traders", participants: [] },
    ],
  };
  const members = {
    members: [
      { userId: "me", displayName: "Me", status: "active" },
      { userId: "ravi", displayName: "Ravi", status: "active" },
      { userId: "asha", displayName: "Asha", email: "asha@example.com", status: "active" },
      { userId: "gone", displayName: "Left", status: "removed" },
    ],
  };

  it("offers teammates and groups, never a customer conversation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => new Response(JSON.stringify(url.startsWith("/api/chat/threads") ? inbox : members)))
    );
    const loaded = await loadShareTargets("me");
    expect(loaded.ok && loaded.targets.map((t) => [t.label, t.threadId ?? t.userId])).toEqual([
      ["Ravi", "t-dm"],
      ["Site team", "t-group"],
      ["Asha", "asha"],
    ]);
  });

  it("says so in a personal workspace", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ threads: [], meta: { activeOrgId: null } }))));
    const loaded = await loadShareTargets("me");
    expect(loaded).toEqual({ ok: false, message: expect.stringMatching(/organization workspace/) });
  });

  it("starts a direct message when there is none, then sends", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      new Response(JSON.stringify(url === "/api/chat/threads" ? { thread: { id: "new-dm" } } : { ok: true }))
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendShare("org", { key: "user:asha", label: "Asha", detail: "", userId: "asha" }, "hello");
    expect(result).toEqual({ ok: true, message: "Sent to Asha. It's in Messages." });
    expect(fetchMock.mock.calls.map((c) => [c[0], JSON.parse(String(c[1]?.body))])).toEqual([
      ["/api/chat/threads", { kind: "dm", orgId: "org", otherUserId: "asha" }],
      ["/api/chat/threads/new-dm/messages", { body: "hello" }],
    ]);
  });
});

describe("sharing outside TaskPilot", () => {
  const text = "Ask TaskPilot chat: who owes me?\n\nQ: who owes me?\nA: Ravi Traders: ₹5,310 & more";

  it("opens WhatsApp with the whole chat filled in, line breaks and all", () => {
    const link = new URL(whatsappLink(text));
    expect(link.origin + link.pathname).toBe("https://wa.me/");
    expect(link.searchParams.get("text")).toBe(text);
  });

  it("opens the mail app with a subject and the chat as the body", () => {
    const link = emailLink("Ask TaskPilot: who owes me?", text);
    expect(link.startsWith("mailto:?subject=")).toBe(true);
    const query = new URLSearchParams(link.slice("mailto:?".length));
    expect(query.get("subject")).toBe("Ask TaskPilot: who owes me?");
    expect(query.get("body")).toBe(text);
  });

  it("keeps a WhatsApp or email link short enough to open, newest questions first", () => {
    const exchanges = Array.from({ length: 40 }, (_, n) => ({
      id: `e${n}`,
      question: `question ${n} about ₹ figures`,
      pending: false,
      answer: `Ravi Traders owes ₹${n},310 — ಬಾಕಿ ಮೊತ್ತ`,
      topics: [],
    })).reverse();
    const text = linkTranscript(exchanges, "who owes me");
    expect(encodeURIComponent(text).length).toBeLessThanOrEqual(LINK_BUDGET);
    expect(text).toContain("question 39");
    expect(text).toMatch(/earlier questions left out/);
  });

  it("names the file after the chat and the day", () => {
    const day = new Date("2026-11-23T10:00:00Z");
    expect(chatFileName("Who owes me money?", day)).toBe("ask-taskpilot-who-owes-me-money-2026-11-23.txt");
    expect(chatFileName(null, day)).toBe("ask-taskpilot-2026-11-23.txt");
    expect(chatFileName("₹₹₹", day)).toBe("ask-taskpilot-2026-11-23.txt");
    expect(chatFileName("create invoice for Ravi Traders phone 9876543210, 10 cement at 450", day)).toBe(
      "ask-taskpilot-create-invoice-for-ravi-traders-phone-98-2026-11-23.txt"
    );
  });
});
