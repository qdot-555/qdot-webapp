import { beforeEach, describe, expect, it, vi } from "vitest";

const runPlan = vi.fn();
const PLAN = { kind: "create-board", name: "Site Work", title: "Make a board", rows: [], note: "", confirmLabel: "Create" };
vi.mock("@/lib/help/run-action", () => ({
  isProblem: (value: unknown) => !!(value as { problem?: string }).problem,
  planAction: vi.fn(async () => PLAN),
  runPlan: (...args: unknown[]) => runPlan(...args),
}));
vi.mock("@/app/marketplace/shop/orders-store", () => ({ readOrders: () => [] }));

// The hook read outside React: the store's current state.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
}));

// Enough of a window for the store to hear a workspace switch.
const fakeWindow = new EventTarget();
vi.stubGlobal("window", fakeWindow);

const store = await import("@/lib/help/use-help-assistant");
const read = () => store.useHelpAssistant();

/** A stand-in for the conversation routes, recording what was sent. */
type Call = { method: string; url: string; body?: unknown };
let calls: Call[] = [];
let failCreate = false;
let claimReply: { status: number; body: unknown } = { status: 200, body: { ok: true } };
let savedMessages: unknown[] = [];
let created = 0;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function fakeServer(url: string, init?: RequestInit): Promise<Response> {
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  calls.push({ method, url, body });
  if (url === "/api/assistant/conversations" && method === "POST") {
    if (failCreate) return Promise.resolve(json({ ok: false }, 500));
    created += 1;
    return Promise.resolve(json({ conversation: { id: `chat-${created}`, title: null, updatedAt: "2026-11-23T10:00:00Z" } }));
  }
  if (url === "/api/assistant/conversations" && method === "GET") {
    return Promise.resolve(json({ conversations: [{ id: "old", title: "Who owes me", updatedAt: "2026-11-20T10:00:00Z", workspaceId: "w" }] }));
  }
  if (/\/messages$/.test(url) && method === "POST") {
    return Promise.resolve(json({ assistantMessage: { id: `msg-${body.clientExchangeId}` } }));
  }
  if (/\/messages$/.test(url) && method === "GET") {
    return Promise.resolve(url.includes("/gone/") ? json({ ok: false }, 404) : json({ messages: savedMessages }));
  }
  if (/\/confirm$/.test(url)) {
    return Promise.resolve(body ? json({ ok: true }) : json(claimReply.body, claimReply.status));
  }
  if (url === "/api/help/ask" && slowAnswer) return slowAnswer.promise;
  return Promise.resolve(json({ ok: true }));
}

/** An answer from the model that arrives when the test says so. */
let slowAnswer: { promise: Promise<Response>; arrive: (answer: string) => void } | null = null;
function holdAnswer() {
  let arrive!: (answer: string) => void;
  const promise = new Promise<Response>((resolve) => {
    arrive = (answer) => resolve(json({ ok: true, answer, topics: [] }));
  });
  slowAnswer = { promise, arrive };
  return slowAnswer;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the shared ask conversation", () => {
  beforeEach(() => {
    calls = [];
    failCreate = false;
    claimReply = { status: 200, body: { ok: true } };
    created = 0;
    vi.stubGlobal("fetch", vi.fn(fakeServer));
    store.newChat();
    runPlan.mockReset();
    runPlan.mockResolvedValue({ ok: true, message: "Made Site Work." });
  });

  it("says hello back by name, at once, newest first", async () => {
    await store.askAssistant("hi", { name: "Shashi Kumar" });
    await store.askAssistant("hello");
    const [newest, first] = read().exchanges;
    expect(first.answer).toMatch(/^Hey Shashi!/);
    expect(newest.answer).toMatch(/^Hey!/);
    expect(newest.pending).toBe(false);
  });

  it("ignores an empty question, and makes no chat for it", async () => {
    await store.askAssistant("   ");
    expect(read().exchanges).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("starts one saved chat on the first question and writes every answer to it", async () => {
    await Promise.all([store.askAssistant("hi"), store.askAssistant("hello")]);
    await settle();
    expect(calls.filter((c) => c.url === "/api/assistant/conversations" && c.method === "POST")).toHaveLength(1);
    const saves = calls.filter((c) => c.url === "/api/assistant/conversations/chat-1/messages");
    expect(saves).toHaveLength(2);
    expect(saves[0].body).toMatchObject({ userBody: "hi", status: "final" });
    expect(read().chatId).toBe("chat-1");
    expect(read().exchanges.every((e) => e.messageId && !e.unsaved)).toBe(true);
  });

  it("saves a plan as waiting, and Confirm claims it on the server before running it once", async () => {
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    expect(calls.find((c) => c.url.endsWith("/messages"))?.body).toMatchObject({ status: "pending_plan" });

    await Promise.all([store.confirmPlan(planned.id, planned.plan!), store.confirmPlan(planned.id, planned.plan!)]);
    expect(runPlan).toHaveBeenCalledTimes(1);
    const confirms = calls.filter((c) => c.url.endsWith("/confirm"));
    expect(confirms.map((c) => c.body)).toEqual([undefined, { result: { ok: true, message: "Made Site Work." } }]);
    expect(read().exchanges[0]).toMatchObject({ plan: undefined, running: false, result: { ok: true } });
  });

  it("does not run a plan the server refuses, and says why", async () => {
    claimReply = { status: 409, body: { ok: false, error: "workspace_mismatch", message: "Made in another workspace." } };
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    await store.confirmPlan(planned.id, planned.plan!);
    expect(runPlan).not.toHaveBeenCalled();
    expect(read().exchanges[0].result).toEqual({ ok: false, message: "Made in another workspace." });
  });

  it("says an expired plan has to be asked for again", async () => {
    claimReply = { status: 410, body: { ok: false, error: "expired" } };
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    await store.confirmPlan(planned.id, planned.plan!);
    expect(runPlan).not.toHaveBeenCalled();
    expect(read().exchanges[0].result?.message).toMatch(/expired/);
  });

  it("still answers, and still runs a plan once, when saving fails", async () => {
    failCreate = true;
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    expect(planned.unsaved).toBe(true);
    await Promise.all([store.confirmPlan(planned.id, planned.plan!), store.confirmPlan(planned.id, planned.plan!)]);
    expect(runPlan).toHaveBeenCalledTimes(1);
    expect(calls.some((c) => c.url.endsWith("/confirm"))).toBe(false);
  });

  it("records a cancel on the server", async () => {
    await store.askAssistant("make a board called Site Work");
    await settle();
    await store.cancelPlan(read().exchanges[0].id);
    expect(read().exchanges[0].result?.message).toMatch(/nothing was created/);
    expect(calls.some((c) => c.url.endsWith("/cancel") && c.method === "POST")).toBe(true);
    expect(runPlan).not.toHaveBeenCalled();
  });

  it("lists saved chats and reopens one as it was, newest first", async () => {
    await store.loadChats();
    expect(read().chats).toEqual([{ id: "old", title: "Who owes me", updatedAt: "2026-11-20T10:00:00Z" }]);

    savedMessages = [
      { id: "u1", role: "user", body: "how do I add a task", payload: null, status: "final", clientExchangeId: "e1" },
      { id: "a1", role: "assistant", body: "Open a board and press Add task.", payload: {}, status: "final", clientExchangeId: "e1" },
      { id: "u2", role: "user", body: "make a board called Site Work", payload: null, status: "final", clientExchangeId: "e2" },
      { id: "a2", role: "assistant", body: "Make a board", payload: { plan: PLAN }, status: "pending_plan", clientExchangeId: "e2" },
      { id: "u3", role: "user", body: "make a board called Yard", payload: null, status: "final", clientExchangeId: "e3" },
      { id: "a3", role: "assistant", body: "", payload: {}, status: "cancelled", clientExchangeId: "e3" },
    ];
    expect(await store.openChat("old")).toBe(true);
    const { chatId, exchanges } = read();
    expect(chatId).toBe("old");
    expect(exchanges.map((e) => e.question)).toEqual([
      "make a board called Yard",
      "make a board called Site Work",
      "how do I add a task",
    ]);
    expect(exchanges[2].answer).toBe("Open a board and press Add task.");
    expect(exchanges[1]).toMatchObject({ plan: PLAN, answer: null, messageId: "a2", chatId: "old" });
    expect(exchanges[0]).toMatchObject({ plan: undefined, result: { ok: true } });
  });

  it("keeps asking in a reopened chat rather than starting another", async () => {
    savedMessages = [];
    await store.openChat("old");
    await store.askAssistant("hi");
    await settle();
    expect(calls.some((c) => c.url === "/api/assistant/conversations" && c.method === "POST")).toBe(false);
    expect(calls.some((c) => c.url === "/api/assistant/conversations/old/messages" && c.method === "POST")).toBe(true);
  });

  it("drops a deleted chat from History when it cannot be opened", async () => {
    await store.loadChats();
    await store.deleteChat("old");
    expect(read().chats).toEqual([]);
    expect(await store.openChat("gone")).toBe(false);
    expect(read().problem).toMatch(/deleted/);
  });

  it("saves an answer to the chat it was asked in, even after a new chat is started", async () => {
    const held = holdAnswer();
    const asking = store.askAssistant("is there a dark mode");
    await settle();
    store.newChat();
    held.arrive("Yes — switch it in Settings.");
    await asking;
    await settle();
    slowAnswer = null;

    expect(read().exchanges).toEqual([]);
    const saved = calls.find((c) => c.url === "/api/assistant/conversations/chat-1/messages" && c.method === "POST");
    expect(saved?.body).toMatchObject({
      userBody: "is there a dark mode",
      assistantBody: "Yes — switch it in Settings.",
      status: "final",
    });
  });

  it("forgets one account's chat when another signs in on the same tab", async () => {
    store.bindAssistantUser("user-a");
    await store.askAssistant("hi");
    await store.loadChats();
    await settle();
    expect(read().exchanges).toHaveLength(1);
    expect(store.isMine(read(), "user-b")).toBe(false);

    store.bindAssistantUser("user-a");
    expect(read().exchanges).toHaveLength(1);

    store.bindAssistantUser("user-b");
    expect(read()).toMatchObject({ owner: "user-b", exchanges: [], chats: null, chatId: null });
    expect(store.isMine(read(), "user-b")).toBe(true);
  });

  it("says why Confirm did nothing when the server could not be reached, and lets it be pressed again", async () => {
    claimReply = { status: 503, body: { ok: false } };
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    await store.confirmPlan(planned.id, planned.plan!);
    expect(runPlan).not.toHaveBeenCalled();
    expect(read().exchanges[0]).toMatchObject({ plan: PLAN, running: false });
    expect(read().exchanges[0].notice).toMatch(/try again/);

    claimReply = { status: 200, body: { ok: true } };
    await store.confirmPlan(planned.id, planned.plan!);
    expect(runPlan).toHaveBeenCalledTimes(1);
    expect(read().exchanges[0].notice).toBeUndefined();
  });

  it("starts a new chat when the workspace is switched", async () => {
    await store.askAssistant("hi");
    await settle();
    expect(read().chatId).toBe("chat-1");
    await store.loadChats();
    fakeWindow.dispatchEvent(new Event("taskpilot:workspace-switched"));
    expect(read()).toMatchObject({ chatId: null, exchanges: [], chats: null });
  });

  it("says when a chat is not saved because History is full", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        url === "/api/assistant/conversations" && init?.method === "POST"
          ? Promise.resolve(json({ ok: false, error: "Conversation limit of 200 reached", code: "history_full" }, 400))
          : fakeServer(url, init)
      )
    );
    await store.askAssistant("hi");
    await settle();
    expect(read().exchanges[0].unsaved).toBe("full");
  });

  it("reopens a long chat in full, fetching earlier pages", async () => {
    const message = (n: number) => ({
      id: `m${n}`,
      role: n % 2 ? "assistant" : "user",
      body: n % 2 ? `answer ${n}` : `question ${n}`,
      payload: n % 2 ? {} : null,
      status: "final",
      clientExchangeId: `e${Math.floor(n / 2)}`,
    });
    const all = Array.from({ length: 70 }, (_, n) => message(n));
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url.startsWith("/api/assistant/conversations/long/messages")) {
          const before = new URL(url, "http://x").searchParams.get("before");
          const end = before ? all.findIndex((m) => m.id === before) : all.length;
          return Promise.resolve(json({ messages: all.slice(Math.max(0, end - 50), end) }));
        }
        return fakeServer(url, init);
      })
    );
    expect(await store.openChat("long")).toBe(true);
    expect(read().exchanges).toHaveLength(35);
    expect(read().exchanges.at(-1)?.question).toBe("question 0");
  });

  it("still claims a plan on the server when a new chat is started while it saves", async () => {
    await store.askAssistant("make a board called Site Work");
    const [planned] = read().exchanges;
    const confirming = store.confirmPlan(planned.id, planned.plan!);
    store.newChat();
    await confirming;
    expect(calls.some((c) => c.url.endsWith("/confirm") && c.body === undefined)).toBe(true);
    expect(runPlan).toHaveBeenCalledTimes(1);
  });

  it("does not let a chat still loading replace a question asked after it was clicked", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith("/api/assistant/conversations/old/messages") && (init?.method ?? "GET") === "GET") await gate;
        return fakeServer(url, init);
      })
    );
    savedMessages = [];
    const opening = store.openChat("old");
    await store.askAssistant("hi");
    release();
    expect(await opening).toBe(false);
    expect(read().exchanges.map((e) => e.question)).toEqual(["hi"]);
    expect(read().loading).toBe(false);
  });

  it("stops the History spinner when a new chat overtakes a chat still loading", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith("/api/assistant/conversations/old/messages")) await gate;
        return fakeServer(url, init);
      })
    );
    const opening = store.openChat("old");
    store.newChat();
    release();
    await opening;
    expect(read().loading).toBe(false);
  });

  it("asks without crypto.randomUUID, as over plain http", async () => {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      await store.askAssistant("hi");
    } finally {
      Object.defineProperty(crypto, "randomUUID", { value: original, configurable: true });
    }
    expect(read().exchanges[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("does not put one workspace's History into another's", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let lists = 1; // the first listing below is not held back
    const chat = (id: string) => ({ id, title: id, updatedAt: "2026-11-20T10:00:00Z" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/assistant/conversations" && (init?.method ?? "GET") === "GET") {
          lists += 1;
          // The old workspace's list is slow and arrives last.
          if (lists === 1) {
            await gate;
            return json({ conversations: [chat("from-a")] });
          }
          return json({ conversations: [chat("from-b")] });
        }
        return fakeServer(url, init);
      })
    );
    await store.loadChats(); // History on screen, so a switch reads it again
    lists = 0;
    const listing = store.loadChats();
    fakeWindow.dispatchEvent(new Event("taskpilot:workspace-switched"));
    await settle();
    release();
    await listing;
    await settle();
    expect(read().chats?.map((c) => c.id)).toEqual(["from-b"]);
    expect(read().listing).toBe(false);
  });

  it("records a cancel on the server even when the save's reply was lost", async () => {
    let dropped = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const reply = await fakeServer(url, init);
        // The first write lands, but its answer never arrives.
        if (/\/messages$/.test(url) && init?.method === "POST" && !dropped) {
          dropped = true;
          return json({ ok: false }, 502);
        }
        return reply;
      })
    );
    await store.askAssistant("make a board called Site Work");
    await settle();
    await store.cancelPlan(read().exchanges[0].id);
    expect(calls.filter((c) => /\/messages$/.test(c.url) && c.method === "POST")).toHaveLength(2);
    expect(calls.some((c) => c.url.endsWith("/cancel"))).toBe(true);
  });

  it("does not say a plan was done or not done when an earlier Confirm's answer was lost", async () => {
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    claimReply = { status: 0, body: null };
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        url.endsWith("/confirm") && claimReply.status === 0 ? Promise.reject(new Error("offline")) : fakeServer(url, init)
      )
    );
    await store.confirmPlan(planned.id, planned.plan!);
    expect(read().exchanges[0].notice).toMatch(/try again/);

    // It had landed: the server now says the plan is no longer waiting.
    claimReply = { status: 409, body: { ok: false, error: "not_pending" } };
    await store.confirmPlan(planned.id, planned.plan!);
    expect(runPlan).not.toHaveBeenCalled();
    expect(read().exchanges[0].result?.message).toMatch(/may not have been done/);
  });

  it.each([
    ["running", null, { ok: false, message: expect.stringMatching(/confirmed somewhere else and is being done/) }],
    ["completed", { ok: true, message: "Made Site Work." }, { ok: true, message: "Made Site Work." }],
    ["failed", null, { ok: false, message: expect.stringMatching(/expired or stopped/) }],
    ["cancelled", { ok: true, message: "Left alone — nothing was created." }, { ok: true, message: "Left alone — nothing was created." }],
  ])("says what a plan had become when Cancel finds it %s on the server", async (status, result, shown) => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        url.endsWith("/cancel")
          ? Promise.resolve(json({ ok: false, error: "not_pending", status, result }, 409))
          : fakeServer(url, init)
      )
    );
    await store.askAssistant("make a board called Site Work");
    await settle();
    await store.cancelPlan(read().exchanges[0].id);
    expect(read().exchanges[0].result).toEqual(shown);
  });

  it.each([
    ["failed", { ok: false, message: "This may or may not have been done — the result never came back. Check before asking again." }],
    ["completed", { ok: true, message: "Made Site Work." }],
    ["cancelled", { ok: true, message: "Left alone — nothing was created." }],
  ])("shows what a plan became when Confirm finds it already %s", async (status, result) => {
    claimReply = { status: 409, body: { ok: false, error: "not_pending", message: { id: "m", status, payload: { result } } } };
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    await store.confirmPlan(planned.id, planned.plan!);
    expect(runPlan).not.toHaveBeenCalled();
    expect(read().exchanges[0].result).toEqual(result);
  });

  it("starts a new chat, and claims plans again, once the open chat was deleted elsewhere", async () => {
    await store.askAssistant("hi");
    await settle();
    // Deleted in another tab: this chat's messages route now answers 404.
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        url.startsWith("/api/assistant/conversations/chat-1/") ? Promise.resolve(json({ ok: false }, 404)) : fakeServer(url, init)
      )
    );
    await store.askAssistant("hello");
    await settle();
    expect(read().exchanges[0].unsaved).toBe(true);
    expect(read().chatId).toBeNull();

    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    expect(planned.chatId).toBe("chat-2");
    await store.confirmPlan(planned.id, planned.plan!);
    expect(calls.some((c) => c.url === `/api/assistant/conversations/chat-2/messages/${planned.messageId}/confirm`)).toBe(true);
    expect(runPlan).toHaveBeenCalledTimes(1);
  });

  it("asks for a chat only once while History is full", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url === "/api/assistant/conversations" && init?.method === "POST") {
          calls.push({ method: "POST", url });
          return Promise.resolve(json({ ok: false, error: "Conversation limit of 200 reached", code: "history_full" }, 400));
        }
        return fakeServer(url, init);
      })
    );
    await store.askAssistant("hi");
    await settle();
    await store.askAssistant("hello");
    await store.askAssistant("hey");
    await settle();
    expect(calls.filter((c) => c.url === "/api/assistant/conversations" && c.method === "POST")).toHaveLength(1);
    expect(read().exchanges.every((e) => e.unsaved === "full")).toBe(true);
  });

  it.each([
    [404, "its chat was deleted elsewhere"],
    [400, "the server would not take the plan"],
  ])("still runs a plan once when its save is refused with %i (%s), as an unsaved plan does", async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        /\/messages$/.test(url) && init?.method === "POST"
          ? Promise.resolve(json({ ok: false, error: "refused" }, status))
          : fakeServer(url, init)
      )
    );
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    await Promise.all([store.confirmPlan(planned.id, planned.plan!), store.confirmPlan(planned.id, planned.plan!)]);
    expect(runPlan).toHaveBeenCalledTimes(1);
    expect(calls.some((c) => c.url.endsWith("/confirm"))).toBe(false);
    expect(read().exchanges[0]).toMatchObject({ plan: undefined, result: { ok: true }, unsaved: true });
  });

  it("does not run a plan when the workspace was switched in another tab", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        /\/messages$/.test(url) && init?.method === "POST"
          ? Promise.resolve(json({ ok: false, error: "workspace_mismatch" }, 409))
          : fakeServer(url, init)
      )
    );
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    expect(planned.unsaved).toBe("workspace");
    await store.confirmPlan(planned.id, planned.plan!);
    expect(runPlan).not.toHaveBeenCalled();
    expect(read().exchanges[0].result?.message).toMatch(/different workspace/);
  });

  it("lets a plan refused for its workspace be confirmed again once reopened", async () => {
    claimReply = { status: 409, body: { ok: false, error: "workspace_mismatch" } };
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    await store.confirmPlan(planned.id, planned.plan!);
    expect(read().exchanges[0].result?.message).toMatch(/different workspace/);

    // Back in the right workspace, the same plan reopened from History.
    claimReply = { status: 200, body: { ok: true } };
    await store.confirmPlan(planned.id, planned.plan!);
    expect(runPlan).toHaveBeenCalledTimes(1);
  });

  it("brings a cancelled plan back when the cancel did not reach the server", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        url.endsWith("/cancel") ? Promise.reject(new Error("offline")) : fakeServer(url, init)
      )
    );
    await store.askAssistant("make a board called Site Work");
    await settle();
    await store.cancelPlan(read().exchanges[0].id);
    expect(read().exchanges[0]).toMatchObject({ plan: PLAN, result: undefined, notice: expect.stringMatching(/wasn't cancelled/) });
  });

  it("keeps the open chat on screen when deleting it fails", async () => {
    await store.askAssistant("hi");
    await settle();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        init?.method === "DELETE" ? Promise.resolve(json({ ok: false }, 500)) : fakeServer(url, init)
      )
    );
    await store.deleteChat("chat-1");
    expect(read()).toMatchObject({ chatId: "chat-1", problem: expect.stringMatching(/Couldn't delete/) });
    expect(read().exchanges).toHaveLength(1);
  });

  it("keeps one chat when another is clicked in History while the first is still being created", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/assistant/conversations" && init?.method === "POST") await gate;
        return fakeServer(url, init);
      })
    );
    const first = store.askAssistant("hi");
    const opening = store.openChat("old");
    const second = store.askAssistant("hello");
    release();
    await Promise.all([first, opening, second]);
    await settle();
    expect(calls.filter((c) => c.url === "/api/assistant/conversations" && c.method === "POST")).toHaveLength(1);
    expect(read().chatId).toBe("chat-1");
  });

  it("shows a long chat's newest page first, then adds the earlier ones behind it", async () => {
    const message = (n: number) => ({
      id: `m${n}`,
      role: n % 2 ? "assistant" : "user",
      body: n % 2 ? `answer ${n}` : `question ${n}`,
      payload: n % 2 ? {} : null,
      status: "final",
      clientExchangeId: `e${Math.floor(n / 2)}`,
    });
    const all = Array.from({ length: 70 }, (_, n) => message(n));
    let seenFirstPage: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith("/api/assistant/conversations/long/messages")) {
          const before = new URL(url, "http://x").searchParams.get("before");
          // By the time an earlier page is asked for, the newest is on screen.
          if (before) seenFirstPage = read().exchanges.map((e) => e.question);
          const end = before ? all.findIndex((m) => m.id === before) : all.length;
          return json({ messages: all.slice(Math.max(0, end - 50), end) });
        }
        return fakeServer(url, init);
      })
    );
    expect(await store.openChat("long")).toBe(true);
    expect(seenFirstPage).toHaveLength(25);
    expect(seenFirstPage[0]).toBe("question 68");
    expect(read().exchanges).toHaveLength(35);
    expect(read().exchanges.at(-1)?.question).toBe("question 0");
  });

  it("keeps a result it could not record, and sends it when the next page loads", async () => {
    vi.useFakeTimers();
    try {
      const stored = new Map<string, string>();
      vi.stubGlobal("localStorage", {
        getItem: (k: string) => stored.get(k) ?? null,
        setItem: (k: string, v: string) => void stored.set(k, v),
        removeItem: (k: string) => void stored.delete(k),
      });
      (fakeWindow as unknown as { localStorage: unknown }).localStorage = globalThis.localStorage;
      store.bindAssistantUser("user-u");
      let recordable = false;
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string, init?: RequestInit) =>
          url.endsWith("/confirm") && init?.body && !recordable ? Promise.reject(new Error("offline")) : fakeServer(url, init)
        )
      );
      await store.askAssistant("make a board called Site Work");
      await vi.runAllTimersAsync();
      const [planned] = read().exchanges;
      const confirming = store.confirmPlan(planned.id, planned.plan!);
      await vi.runAllTimersAsync();
      await confirming;
      expect(stored.get("taskpilot:assistant-unrecorded:user-u")).toContain(planned.messageId!);

      // Someone else signing in on this browser does not send them as theirs.
      recordable = true;
      store.bindAssistantUser("user-v");
      await vi.runAllTimersAsync();
      expect(stored.get("taskpilot:assistant-unrecorded:user-u")).toContain(planned.messageId!);
      expect(calls.filter((c) => c.url.endsWith("/confirm") && c.body)).toHaveLength(0);

      // Theirs are sent once they are signed in again.
      store.bindAssistantUser("user-u");
      await vi.runAllTimersAsync();
      expect(stored.has("taskpilot:assistant-unrecorded:user-u")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a plan still running when the chat was read, and reads it again on reopening", async () => {
    savedMessages = [
      { id: "u1", role: "user", body: "make a board called Site Work", payload: null, status: "final", clientExchangeId: "e1" },
      { id: "a1", role: "assistant", body: "Make a board", payload: { plan: PLAN }, status: "running", clientExchangeId: "e1" },
    ];
    await store.openChat("old");
    expect(read().exchanges[0]).toMatchObject({ running: true, notice: expect.stringMatching(/couple of minutes/) });

    savedMessages = [
      savedMessages[0],
      { id: "a1", role: "assistant", body: "", payload: {}, status: "failed", clientExchangeId: "e1" },
    ];
    expect(await store.openChat("old")).toBe(true);
    expect(read().exchanges[0]).toMatchObject({ running: undefined, result: { ok: false } });
  });

  it("reads History again after a workspace switch if it was showing", async () => {
    await store.loadChats();
    fakeWindow.dispatchEvent(new Event("taskpilot:workspace-switched"));
    await settle();
    expect(read().chats).toEqual([{ id: "old", title: "Who owes me", updatedAt: "2026-11-20T10:00:00Z" }]);
  });

  it("starts a new chat when the open one is deleted", async () => {
    await store.askAssistant("hi");
    await settle();
    await store.deleteChat("chat-1");
    expect(read()).toMatchObject({ chatId: null, exchanges: [] });
  });

  it("keeps a question still being answered when the open chat is read again", async () => {
    savedMessages = [
      { id: "u1", role: "user", body: "make a board called Site Work", payload: null, status: "final", clientExchangeId: "e1" },
      { id: "a1", role: "assistant", body: "Make a board", payload: { plan: PLAN }, status: "running", clientExchangeId: "e1" },
    ];
    await store.openChat("old");
    const answer = holdAnswer();
    const asking = store.askAssistant("how do i add a task");
    await settle();
    expect(read().exchanges[0].pending).toBe(true);

    // Read again to see how the plan went, while the question is still out.
    savedMessages = [
      savedMessages[0],
      { id: "a1", role: "assistant", body: "", payload: { result: { ok: true, message: "Made Site Work." } }, status: "completed", clientExchangeId: "e1" },
    ];
    // Asking bumped the open-chat turn, so this read is not overtaken by it.
    expect(await store.openChat("old")).toBe(true);
    expect(read().exchanges.map((e) => e.question)).toEqual(["how do i add a task", "make a board called Site Work"]);
    expect(read().exchanges[1].result).toEqual({ ok: true, message: "Made Site Work." });

    answer.arrive("Open a board and press Add task.");
    await asking;
    await settle();
    expect(read().exchanges[0]).toMatchObject({ pending: false, answer: "Open a board and press Add task." });
    slowAnswer = null;
  });

  it("shows a question whole when its answer was on the next page back", async () => {
    const pair = (n: number) => [
      { id: `u${n}`, role: "user", body: `question ${n}`, payload: null, status: "final", clientExchangeId: `e${n}` },
      { id: `a${n}`, role: "assistant", body: `answer ${n}`, payload: {}, status: "final", clientExchangeId: `e${n}` },
    ];
    // 26 pairs, oldest first, with pair 1 split across the page boundary: its
    // question on the newest page of 50, its answer on the page before.
    const flat = Array.from({ length: 26 }, (_, n) => pair(n)).flat();
    const all = [flat[0], flat[3], flat[1], flat[2], ...flat.slice(4)];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith("/api/assistant/conversations/split/messages")) {
          const before = new URL(url, "http://x").searchParams.get("before");
          const end = before ? all.findIndex((m) => m.id === before) : all.length;
          return json({ messages: all.slice(Math.max(0, end - 50), end) });
        }
        return fakeServer(url, init);
      })
    );
    expect(await store.openChat("split")).toBe(true);
    const shown = read().exchanges;
    expect(shown).toHaveLength(26);
    expect(shown.every((e) => e.answer?.startsWith("answer"))).toBe(true);
  });

  it("keeps the chat when Confirm finds only the plan missing from it", async () => {
    savedMessages = [];
    await store.loadChats();
    await store.openChat("old");
    claimReply = { status: 404, body: { ok: false, error: "not_found" } };
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    await store.confirmPlan(planned.id, planned.plan!);
    expect(runPlan).not.toHaveBeenCalled();
    expect(read().exchanges[0].result?.message).toMatch(/no longer in the chat/);
    expect(read().chatId).toBe("old");
    expect(read().chats?.some((c) => c.id === "old")).toBe(true);
  });

  it("says when the start of a long chat could not be loaded", async () => {
    const message = (n: number) => ({
      id: `m${n}`,
      role: n % 2 ? "assistant" : "user",
      body: n % 2 ? `answer ${n}` : `question ${n}`,
      payload: n % 2 ? {} : null,
      status: "final",
      clientExchangeId: `e${Math.floor(n / 2)}`,
    });
    const all = Array.from({ length: 70 }, (_, n) => message(n));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith("/api/assistant/conversations/long/messages")) {
          if (new URL(url, "http://x").searchParams.get("before")) return json({ ok: false }, 500);
          return json({ messages: all.slice(-50) });
        }
        return fakeServer(url, init);
      })
    );
    expect(await store.openChat("long")).toBe(true);
    expect(read()).toMatchObject({ partial: true, problem: expect.stringMatching(/start of this chat/) });
    store.newChat();
    expect(read().partial).toBe(false);
  });

  it("does not bring back a chat deleted while History was loading", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/assistant/conversations" && (init?.method ?? "GET") === "GET") await gate;
        return fakeServer(url, init);
      })
    );
    const listing = store.loadChats();
    await store.deleteChat("old");
    release();
    await listing;
    expect(read().chats?.some((c) => c.id === "old")).toBe(false);
  });

  it("says no workspace is open, not that it is another one, when none is", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        /\/messages$/.test(url) && init?.method === "POST"
          ? Promise.resolve(json({ ok: false, error: "workspace_mismatch", code: "no_workspace" }, 409))
          : fakeServer(url, init)
      )
    );
    await store.askAssistant("make a board called Site Work");
    await settle();
    const [planned] = read().exchanges;
    expect(planned.unsaved).toBe("no-workspace");
    await store.confirmPlan(planned.id, planned.plan!);
    expect(runPlan).not.toHaveBeenCalled();
    expect(read().exchanges[0].result?.message).toMatch(/No workspace is open/);
  });

  it("loads History for the new workspace when it is switched during History's first load", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let lists = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/assistant/conversations" && (init?.method ?? "GET") === "GET") {
          lists += 1;
          if (lists === 1) await gate;
        }
        return fakeServer(url, init);
      })
    );
    store.newChat();
    fakeWindow.dispatchEvent(new Event("taskpilot:workspace-switched"));
    await settle();
    const first = store.loadChats();
    fakeWindow.dispatchEvent(new Event("taskpilot:workspace-switched"));
    release();
    await first;
    await settle();
    expect(read()).toMatchObject({ listing: false, chats: [{ id: "old" }] });
  });

  it("asks for a chat only once, and says why, when no workspace is open", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url === "/api/assistant/conversations" && init?.method === "POST") {
          calls.push({ method: "POST", url });
          return Promise.resolve(json({ ok: false, error: "No active workspace", code: "no_workspace" }, 400));
        }
        return fakeServer(url, init);
      })
    );
    await store.askAssistant("hi");
    await settle();
    await store.askAssistant("hello");
    await settle();
    expect(calls.filter((c) => c.url === "/api/assistant/conversations" && c.method === "POST")).toHaveLength(1);
    expect(read().exchanges.every((e) => e.unsaved === "no-workspace")).toBe(true);
  });

  it("says a chat longer than it reads is only its latest part", async () => {
    const all = Array.from({ length: 1100 }, (_, n) => ({
      id: `m${String(n).padStart(4, "0")}`,
      role: n % 2 ? "assistant" : "user",
      body: n % 2 ? `answer ${n}` : `question ${n}`,
      payload: n % 2 ? {} : null,
      status: "final",
      clientExchangeId: `e${Math.floor(n / 2)}`,
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith("/api/assistant/conversations/huge/messages")) {
          const before = new URL(url, "http://x").searchParams.get("before");
          const end = before ? all.findIndex((m) => m.id === before) : all.length;
          return json({ messages: all.slice(Math.max(0, end - 50), end) });
        }
        return fakeServer(url, init);
      })
    );
    expect(await store.openChat("huge")).toBe(true);
    expect(read().exchanges).toHaveLength(500);
    expect(read().partial).toBe(true);
  });
});
