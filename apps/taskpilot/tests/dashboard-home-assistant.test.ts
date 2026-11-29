// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HomeAssistant from "@/components/dashboard/HomeAssistant";
import { newChat } from "@/lib/help/use-help-assistant";

// Saving the chat is tested on its own (help-assistant-store.test.ts). Here it
// is out of the way, so every request counted below is the box answering or
// acting, as before chats were saved.
vi.mock("@/lib/help/chat-api", () => ({
  createChat: async () => null,
  saveExchange: async () => ({ status: 0 }),
  listChats: async () => [],
  loadChat: async () => null,
  removeChat: async () => true,
  claimPlan: async () => ({ ok: false, status: 0 }),
  completePlan: async () => 200,
  cancelSavedPlan: async () => ({ status: 200 }),
}));
import { HELP_TOPICS } from "@/lib/help/registry";
import type { HelpTopic } from "@/lib/help/types";

const topic = (id: string): HelpTopic => {
  const found = HELP_TOPICS.find((entry) => entry.id === id);
  if (!found) throw new Error(`no such topic: ${id}`);
  return found;
};

/** Stands in for /api/help/ask. */
function reply(body: {
  answer: string | null;
  topics: HelpTopic[];
  /** False when a file was sent and nothing could read it. */
  readFiles?: boolean;
}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, ...body }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    )
  );
}

async function ask(question: string) {
  const user = userEvent.setup();
  await user.type(
    screen.getByLabelText("Ask a question about TaskPilot"),
    question
  );
  await user.click(screen.getByRole("button", { name: "Ask" }));
}

describe("the ask box on the dashboard", () => {
  beforeEach(() => {
    reply({ answer: null, topics: [] });
    // The conversation is shared by every ask box and outlives a render, so
    // each test starts from an empty one.
    newChat();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the question to the help route", async () => {
    render(createElement(HomeAssistant));
    await ask("how do i add a task");

    const call = vi.mocked(fetch).mock.calls[0];
    expect(call[0]).toBe("/api/help/ask");
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      question: "how do i add a task",
    });
  });

  it("shows the answer with a link to the page that does it", async () => {
    reply({
      answer: "Team Management sends the invitation and sets their role.",
      topics: [topic("team")],
    });
    render(createElement(HomeAssistant));
    await ask("how do i get a colleague onto my team");

    expect(
      await screen.findByText(
        "Team Management sends the invitation and sets their role."
      )
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /Open Team Management/ })
        .getAttribute("href")
    ).toBe("/settings/team");
  });

  it("falls back to the written entry when the model does not answer", async () => {
    // Route reached, no prose: the help index's own wording stands in, so the
    // box still answers with something true.
    reply({ answer: null, topics: [topic("task-create")] });
    render(createElement(HomeAssistant));
    await ask("how do i add a task");

    expect(await screen.findByText("How do I add a task?")).toBeTruthy();
    expect(
      screen.getAllByRole("link", { name: /Open Boards/ })[0].getAttribute("href")
    ).toBe("/board");
  });

  it("says it has no answer instead of offering the closest one", async () => {
    reply({ answer: null, topics: [] });
    render(createElement(HomeAssistant));
    await ask("what is the weather in bengaluru");

    expect(
      await screen.findByText("I don’t have an answer for that.")
    ).toBeTruthy();
    // Nothing from the index is passed off as a reply to a question it does not
    // answer.
    expect(screen.queryByRole("link", { name: /Open Boards/ })).toBeNull();
  });

  it("answers from the browser when the route cannot be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      })
    );
    render(createElement(HomeAssistant));
    await ask("how do i invite someone to my team");

    expect(await screen.findByText("How do I invite someone to my team?", {
      selector: "p",
    })).toBeTruthy();
  });

  it("marks a module that is not built yet", async () => {
    reply({
      answer: "Not yet. Licenses is where you will track renewals.",
      topics: [topic("wip-licenses")],
    });
    render(createElement(HomeAssistant));
    await ask("can i track licence renewals");

    expect(await screen.findByText("Not built yet")).toBeTruthy();
  });

  it("keeps the question on screen, and says it is working", async () => {
    render(createElement(HomeAssistant));
    await ask("how do i add a task");

    expect(screen.getByText("how do i add a task")).toBeTruthy();
  });

  it("answers a starter question in one tap", async () => {
    reply({ answer: null, topics: [topic("board-create")] });
    const user = userEvent.setup();
    render(createElement(HomeAssistant));

    await user.click(screen.getByRole("button", { name: "Create a board" }));

    expect(
      (await screen.findAllByRole("link", { name: /Open Boards/ }))[0].getAttribute(
        "href"
      )
    ).toBe("/board");
  });

  it("says hello back by name, without asking the model", async () => {
    render(createElement(HomeAssistant, { name: "Shashidhara Gowda" }));
    await ask("hi");

    expect(
      await screen.findByText(/^Hey Shashidhara! What would you like to know\?/)
    ).toBeTruthy();
    // A hello costs nothing and answers instantly.
    expect(fetch).not.toHaveBeenCalled();
  });

  it("says what it can do when that is what was asked", async () => {
    render(createElement(HomeAssistant));
    // The question people type second. Answered here rather than sent away: the
    // help index describes the app and has no entry for the box itself, so this
    // used to come back as "I don't have an answer for that".
    await ask("what you will do");

    expect(await screen.findByText(/I am the ask box for this app/)).toBeTruthy();
    expect(
      screen.getByText(/nothing is written until you press Confirm/i)
    ).toBeTruthy();
    expect(screen.queryByText(/I don’t have an answer for that/)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("still answers a question that opens with hello", async () => {
    reply({ answer: null, topics: [topic("board-create")] });
    render(createElement(HomeAssistant, { name: "Shashidhara" }));
    await ask("hi how do i create a board");

    expect(
      await screen.findByText(/Open Boards and choose New board/)
    ).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reads the invoice off the order the person actually placed", async () => {
    window.localStorage.setItem(
      "taskpilot:marketplace:orders:v1",
      JSON.stringify([
        {
          id: "TP-20260910-A1B2",
          placedAt: "2026-09-10T06:30:00.000Z",
          lines: [
            {
              itemId: "i1",
              item: "Ledger book",
              quantity: 2,
              unitCode: "NOS",
              unitTotal: 118,
              taxable: 200,
              tax: 36,
              total: 236,
            },
          ],
          totals: { items: 1, units: 2, taxable: 200, tax: 36, total: 236 },
          address: {
            id: "a1",
            name: "Shashidhara",
            line1: "12 Main Road",
            city: "Bengaluru",
            state: "Karnataka",
            pincode: "560001",
            phone: "9876543210",
          },
          payment: { method: "upi", label: "UPI", detail: "PhonePe" },
          status: "placed",
        },
      ])
    );

    render(createElement(HomeAssistant, { name: "Shashidhara" }));
    await ask("give me the invoice for this");

    expect(await screen.findByText("Order TP-20260910-A1B2")).toBeTruthy();
    // Twice over: once against the line, once as the order total.
    expect(screen.getAllByText("₹236.00")).toHaveLength(2);
    expect(screen.getByText("₹36.00")).toBeTruthy();
    expect(screen.getByText("UPI — PhonePe")).toBeTruthy();
    expect(screen.getByText(/not a tax invoice/)).toBeTruthy();
    // Real money is never sent to a model to be phrased.
    expect(fetch).not.toHaveBeenCalled();
    window.localStorage.clear();
  });

  it("does not invent an order when none was placed", async () => {
    window.localStorage.clear();
    render(createElement(HomeAssistant));
    await ask("payment details");

    expect(await screen.findByText("No orders in this browser")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows what it will create, and writes nothing until Confirm", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit = {}) => {
        calls.push({
          url: String(url),
          method: init.method ?? "GET",
          body: init.body ? String(init.body) : undefined,
        });
        const payload =
          init.method === "POST"
            ? { ok: true, board: { id: "board-9", name: "Site Work" } }
            : { ok: true };
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      })
    );

    const user = userEvent.setup();
    render(createElement(HomeAssistant, { name: "Shashidhara" }));
    await ask("create a board called Site Work");

    // The plan is on screen and the database has not been touched. Asserted on
    // the rows rather than the heading, since a chip is also labelled "Create a
    // board".
    expect(await screen.findByText("Board name")).toBeTruthy();
    expect(screen.getByText("Site Work")).toBeTruthy();
    expect(screen.getByText("To Do, In Progress and Done")).toBeTruthy();
    expect(screen.getByText(/Nothing is created until you confirm/)).toBeTruthy();
    expect(calls.filter((call) => call.method === "POST")).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Create board" }));

    expect(
      await screen.findByText(/Created the board "Site Work"/)
    ).toBeTruthy();
    const posts = calls.filter((call) => call.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe("/api/boards");
    expect(JSON.parse(String(posts[0].body))).toEqual({ name: "Site Work" });
  });

  it("warns that an invitation is a real email, and sends none until Confirm", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit = {}) => {
        calls.push({
          url: String(url),
          method: init.method ?? "GET",
          body: init.body ? String(init.body) : undefined,
        });
        const payload = String(url).startsWith("/api/organizations/")
          ? { ok: true, invitation: { id: "inv-1" } }
          : {
              ok: true,
              organizations: [
                { id: "org-1", name: "Nandi Associates", role: "owner" },
              ],
            };
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      })
    );

    const user = userEvent.setup();
    render(createElement(HomeAssistant, { name: "Shashidhara" }));
    await ask("invite ravi@example.com as admin");

    expect(
      await screen.findByText(/sends a real email to ravi@example.com/)
    ).toBeTruthy();
    expect(
      screen.getByText("admin — can invite others and change settings")
    ).toBeTruthy();
    expect(calls.filter((call) => call.method === "POST")).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Send invitation" }));

    expect(
      await screen.findByText(/Invited ravi@example.com to Nandi Associates/)
    ).toBeTruthy();
    const posts = calls.filter((call) => call.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe("/api/organizations/org-1/invitations");
    expect(JSON.parse(String(posts[0].body))).toEqual({
      email: "ravi@example.com",
      role: "admin",
    });
  });

  it("creates nothing when the plan is cancelled", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    const user = userEvent.setup();
    render(createElement(HomeAssistant));
    await ask("create a board called Site Work");

    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(screen.getByText("Left alone — nothing was created.")).toBeTruthy();
    expect(
      vi.mocked(fetchMock).mock.calls.filter(([, init]) => init?.method === "POST")
    ).toEqual([]);
  });

  it("asks which board rather than choosing one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        new Response(
          JSON.stringify(
            String(url) === "/api/boards"
              ? {
                  ok: true,
                  boards: [
                    { id: "b1", name: "Site Work" },
                    { id: "b2", name: "Accounts" },
                  ],
                }
              : { ok: true }
          ),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
    );

    render(createElement(HomeAssistant));
    await ask("add a task Call the vendor");

    expect(
      await screen.findByText(/Which board should it go on\? You have: Site Work, Accounts\./)
    ).toBeTruthy();
  });

  it("will not send an empty question", async () => {
    render(createElement(HomeAssistant));

    expect(
      screen.getByRole("button", { name: "Ask" }).hasAttribute("disabled")
    ).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("empties the box after asking, and starts a new chat on request", async () => {
    const user = userEvent.setup();
    render(createElement(HomeAssistant));
    await ask("how do i add a task");

    expect(
      (
        screen.getByLabelText(
          "Ask a question about TaskPilot"
        ) as HTMLInputElement
      ).value
    ).toBe("");

    await user.click(screen.getByRole("button", { name: "New chat" }));
    expect(screen.queryByText("how do i add a task")).toBeNull();
    // The starters come back with the empty chat.
    expect(screen.getByRole("button", { name: "Create a board" })).toBeTruthy();
  });

  it("goes back to the chat when a question is asked from History", async () => {
    reply({ answer: "Open a board and press Add task.", topics: [] });
    const user = userEvent.setup();
    render(createElement(HomeAssistant));
    await user.click(screen.getByRole("button", { name: "History" }));
    expect(await screen.findByText("No saved chats yet")).toBeTruthy();

    await ask("how do i add a task");
    expect(await screen.findByText("Open a board and press Add task.")).toBeTruthy();
    expect(screen.queryByText("No saved chats yet")).toBeNull();
  });

  it("puts the newest answer above the older ones", async () => {
    render(createElement(HomeAssistant));
    await ask("how do i add a task");
    await ask("is there a dark mode");

    const questions = screen
      .getAllByText(/^(how do i add a task|is there a dark mode)$/)
      .map((node) => node.textContent);
    expect(questions).toEqual(["is there a dark mode", "how do i add a task"]);
  });

  describe("with a file attached", () => {
    const bill = () =>
      new File(["fake png bytes"], "bill.png", { type: "image/png" });

    /**
     * The picker itself, rather than the paperclip that clicks it — the input is
     * hidden from sight on purpose, so there is no label to find it by.
     */
    async function attach(file: File) {
      const user = userEvent.setup();
      const input = document.querySelector(
        'input[type="file"]'
      ) as HTMLInputElement;
      await user.upload(input, file);
      return user;
    }

    it("shows the file as a chip, and lets it be taken off again", async () => {
      render(createElement(HomeAssistant));
      const user = await attach(bill());

      expect(await screen.findByText("bill.png")).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "Remove bill.png" }));
      expect(screen.queryByText("bill.png")).toBeNull();
    });

    it("sends the file with the question, and clears it afterwards", async () => {
      reply({ answer: "That is a bill for ₹1,200.", topics: [] });
      render(createElement(HomeAssistant));
      await attach(bill());
      await screen.findByText("bill.png");
      await ask("what is this");

      const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
      expect(body.question).toBe("what is this");
      expect(body.attachments).toHaveLength(1);
      expect(body.attachments[0].name).toBe("bill.png");
      expect(body.attachments[0].mimeType).toBe("image/png");
      // Base64 of the bytes, with no data: prefix — the shape the model wants.
      expect(body.attachments[0].data).toBe(btoa("fake png bytes"));
      // The composer is empty again, so the next question does not silently
      // carry the last question's file.
      expect(
        screen.queryByRole("button", { name: "Remove bill.png" })
      ).toBeNull();
      // The name stays visible on the question, though, so it is clear what was
      // read.
      expect(await screen.findByText("That is a bill for ₹1,200.")).toBeTruthy();
      expect(screen.getByText("bill.png")).toBeTruthy();
    });

    it("opens the file when the chip is clicked, and says it was not uploaded", async () => {
      render(createElement(HomeAssistant));
      const user = await attach(bill());
      await screen.findByText("bill.png");

      await user.click(screen.getByRole("button", { name: "Preview bill.png" }));

      const dialog = await screen.findByRole("dialog");
      expect(dialog.textContent).toContain("bill.png");
      // The one thing a preview could otherwise imply.
      expect(dialog.textContent).toContain("Nothing has been uploaded or saved");
      // Drawn from the bytes in this tab, with no request behind it.
      const image = screen.getByAltText("bill.png") as HTMLImageElement;
      expect(image.src).toBe(`data:image/png;base64,${btoa("fake png bytes")}`);
      expect(fetch).not.toHaveBeenCalled();
    });

    it("prints a CSV as text rather than refusing to show it", async () => {
      render(createElement(HomeAssistant));
      const user = await attach(
        new File(["item,price\nCement Bag,450\n"], "items.csv", {
          type: "text/csv",
        })
      );
      await screen.findByText("items.csv");

      await user.click(screen.getByRole("button", { name: "Preview items.csv" }));

      expect(
        (await screen.findByRole("dialog")).textContent
      ).toContain("Cement Bag,450");
    });

    it("shuts the preview and leaves the file attached", async () => {
      // Looking is not the same as changing your mind: closing the dialog puts
      // you back at the composer with the file still on the question.
      render(createElement(HomeAssistant));
      const user = await attach(bill());
      await screen.findByText("bill.png");
      await user.click(screen.getByRole("button", { name: "Preview bill.png" }));
      await screen.findByRole("dialog");

      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByRole("button", { name: "Remove bill.png" })).toBeTruthy();
    });

    it("refuses a file over the size limit, and says why", async () => {
      // A type nobody can read is not tested here: the picker's own `accept`
      // list keeps it out of the dialog, so the size is what actually gets
      // through to be refused. `attachmentProblem` covers the types.
      render(createElement(HomeAssistant));
      await attach(
        new File(["x".repeat(4 * 1024 * 1024)], "huge.png", {
          type: "image/png",
        })
      );

      expect(await screen.findByText(/The limit is 3.0 MB per file/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Remove huge.png" })).toBeNull();
    });

    it("says it could not read the file when nothing could", async () => {
      // The written index stands in for the model, and it cannot open a PDF —
      // so the honest report is a failure to read, not an answer as if no file
      // had been attached.
      reply({ answer: null, topics: [], readFiles: false });
      render(createElement(HomeAssistant));
      await attach(bill());
      await screen.findByText("bill.png");
      await ask("what is this");

      expect(
        await screen.findByText(/could not read that file just now/)
      ).toBeTruthy();
      expect(screen.getByText(/Nothing was stored either way/)).toBeTruthy();
    });

    it("does not turn an attached instruction into a plan", async () => {
      // "Create a board called Site Work" with a file attached is a question
      // about the file, not an order — and a plan would ignore what was
      // attached entirely.
      reply({ answer: "That file lists three sites.", topics: [] });
      render(createElement(HomeAssistant));
      await attach(bill());
      await screen.findByText("bill.png");
      await ask("create a board called Site Work");

      expect(await screen.findByText("That file lists three sites.")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Create board" })).toBeNull();
      expect(vi.mocked(fetch).mock.calls[0][0]).toBe("/api/help/ask");
    });
  });
});
