import { afterEach, describe, expect, it, vi } from "vitest";
import { parseAction } from "@/lib/help/actions";
import { isProblem, planAction, runPlan } from "@/lib/help/run-action";
import { HELP_TOPICS, STARTER_QUESTIONS } from "@/lib/help/registry";

describe("parseAction", () => {
  it("reads an instruction to create a board", () => {
    for (const [said, name] of [
      ["create a board called Site Work", "Site Work"],
      ["Create a new board named Site Work", "Site Work"],
      ["make a board Site Work", "Site Work"],
      ["add board: Site Work", "Site Work"],
      ['can you create a board called "Site Work"', "Site Work"],
      ["please make a new board titled Site Work", "Site Work"],
      ["i want to create a board for Site Work", "Site Work"],
    ] as const) {
      expect(parseAction(said), said).toEqual({ kind: "create-board", name });
    }
  });

  it("reads an instruction to add a task, and where it goes", () => {
    expect(parseAction("add a task Call the vendor to Site Work")).toEqual({
      kind: "create-task",
      title: "Call the vendor",
      board: "Site Work",
    });
    expect(parseAction("create task called Pay the GST in Accounts board")).toEqual({
      kind: "create-task",
      title: "Pay the GST",
      board: "Accounts",
    });
    // No board said: the plan works out whether there is only one it could mean.
    expect(parseAction("add a task Call the vendor")).toEqual({
      kind: "create-task",
      title: "Call the vendor",
    });
  });

  it("takes the board from the last preposition, not the first", () => {
    // The title itself often contains an "in" or a "to". Reading the first one
    // gave a board of "bulk in Site Work" — a name no workspace has, so the plan
    // stopped, but it stopped saying something nobody typed.
    expect(parseAction("add a task Order cement in bulk in Site Work")).toEqual({
      kind: "create-task",
      title: "Order cement in bulk",
      board: "Site Work",
    });
    expect(parseAction("create a task Reply to Ravi in Accounts board")).toEqual({
      kind: "create-task",
      title: "Reply to Ravi",
      board: "Accounts",
    });
    expect(parseAction("add a column called Ready to ship to Site Work")).toEqual({
      kind: "create-column",
      name: "Ready to ship",
      board: "Site Work",
    });
  });

  it("reads an instruction to add a column, and which board it goes on", () => {
    expect(parseAction("add a column called Review to Site Work")).toEqual({
      kind: "create-column",
      name: "Review",
      board: "Site Work",
    });
    expect(parseAction("create a column Review")).toEqual({
      kind: "create-column",
      name: "Review",
    });
    // A name that ends in "on something" is read as a board, because that is what
    // "on" nearly always means here. The confirmation card shows the split, so a
    // column really called "Waiting on client" is caught before it is created.
    expect(parseAction("create a column Waiting on client")).toEqual({
      kind: "create-column",
      name: "Waiting",
      board: "client",
    });
  });

  it("reads an invitation, and the role when one is said", () => {
    expect(parseAction("invite ravi@example.com")).toEqual({
      kind: "invite-member",
      email: "ravi@example.com",
    });
    expect(parseAction("invite Ravi@Example.com as an admin")).toEqual({
      kind: "invite-member",
      email: "ravi@example.com",
      role: "admin",
    });
    expect(parseAction("please add priya@example.com to my team as viewer")).toEqual({
      kind: "invite-member",
      email: "priya@example.com",
      role: "viewer",
    });
    // No address means nobody to write to, so the help index answers instead.
    expect(parseAction("invite ravi to my team")).toBeNull();
  });

  it("leaves questions about the app alone", () => {
    for (const question of [
      "how do i create a board",
      "can i create a board",
      "where do i add a task",
      "what is a board",
      "create a board", // Nothing to name it, so this is a how-to.
      "add a task", // Same.
      "hi",
      "give me the invoice for this",
      "why is my item missing from the shop",
      "add a column", // Nothing to name it, so this is a how-to as well.
      "who can invite people", // A question about roles, not an invitation.
    ]) {
      expect(parseAction(question), question).toBeNull();
    }
  });

  it("never intercepts a written help topic or a starter question", () => {
    for (const text of [
      ...HELP_TOPICS.map((topic) => topic.question),
      ...STARTER_QUESTIONS.map((starter) => starter.question),
    ]) {
      expect(parseAction(text), text).toBeNull();
    }
  });
});

/** Stands in for the read-only endpoints the planner uses. */
function serve(routes: Record<string, unknown>, status = 200) {
  const fetchMock = vi.fn(async (url: string) => {
    // Longest first, so "/api/boards" does not swallow a request for one board's
    // columns.
    const key = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((route) => String(url).startsWith(route));
    return new Response(JSON.stringify(key ? routes[key] : { ok: false }), {
      status: key ? status : 404,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const BOARDS = {
  "/api/boards": {
    ok: true,
    boards: [
      { id: "11111111-1111-1111-1111-111111111111", name: "Site Work" },
      { id: "22222222-2222-2222-2222-222222222222", name: "Accounts" },
    ],
  },
};

const COLUMNS = {
  "/api/boards/11111111-1111-1111-1111-111111111111/columns": {
    ok: true,
    columns: [
      { id: "aaaaaaaa-1111-1111-1111-111111111111", name: "In Progress", position: 1 },
      { id: "bbbbbbbb-1111-1111-1111-111111111111", name: "To Do", position: 0 },
    ],
  },
};

describe("planAction", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("describes a board before creating one, and creates nothing yet", async () => {
    const fetchMock = serve({});
    const plan = await planAction({ kind: "create-board", name: "Site Work" });

    expect(isProblem(plan)).toBe(false);
    if (isProblem(plan)) return;
    expect(plan.rows).toEqual([
      { label: "Board name", value: "Site Work" },
      { label: "Columns", value: "To Do, In Progress and Done" },
      { label: "Workspace", value: "The one selected in the header" },
    ]);
    expect(plan.note).toContain("Nothing is created until you confirm");
    // Planning is planning: no request at all, let alone a write.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("finds the board and the column a task would land in", async () => {
    serve({ ...BOARDS, ...COLUMNS });
    const plan = await planAction({
      kind: "create-task",
      title: "Call the vendor",
      board: "site work",
    });

    expect(isProblem(plan)).toBe(false);
    if (isProblem(plan) || plan.kind !== "create-task") return;
    expect(plan.boardName).toBe("Site Work");
    // The first column by position, which is where the board's own button puts one.
    expect(plan.columnName).toBe("To Do");
    expect(plan.columnId).toBe("bbbbbbbb-1111-1111-1111-111111111111");
    expect(plan.rows).toEqual([
      { label: "Task", value: "Call the vendor" },
      { label: "Board", value: "Site Work" },
      { label: "Column", value: "To Do" },
    ]);
  });

  it("asks which board rather than picking one", async () => {
    serve({ ...BOARDS, ...COLUMNS });
    const plan = await planAction({ kind: "create-task", title: "Call the vendor" });

    expect(isProblem(plan)).toBe(true);
    if (!isProblem(plan)) return;
    expect(plan.problem).toContain("Which board");
    expect(plan.problem).toContain("Site Work, Accounts");
  });

  it("says so when there is no such board", async () => {
    serve({ ...BOARDS, ...COLUMNS });
    const plan = await planAction({
      kind: "create-task",
      title: "Call the vendor",
      board: "Marketing",
    });

    expect(isProblem(plan)).toBe(true);
    if (!isProblem(plan)) return;
    expect(plan.problem).toContain('no board called "Marketing"');
  });

  it("does not plan a task when there is nowhere to put one", async () => {
    serve({ "/api/boards": { ok: true, boards: [] } });
    const plan = await planAction({ kind: "create-task", title: "Call the vendor" });

    expect(isProblem(plan)).toBe(true);
    if (!isProblem(plan)) return;
    expect(plan.problem).toContain("no boards in this workspace yet");
  });

  it("puts a new column at the end of the board that was named", async () => {
    serve({ ...BOARDS, ...COLUMNS });
    const plan = await planAction({
      kind: "create-column",
      name: "Review",
      board: "Accounts",
    });

    expect(isProblem(plan)).toBe(false);
    if (isProblem(plan) || plan.kind !== "create-column") return;
    expect(plan.boardId).toBe("22222222-2222-2222-2222-222222222222");
    expect(plan.rows).toEqual([
      { label: "Column", value: "Review" },
      { label: "Board", value: "Accounts" },
      { label: "Position", value: "Last, at the right-hand end" },
    ]);
    expect(plan.note).toContain("Nothing is created until you confirm");
  });

  it("says an invitation is an email before sending one", async () => {
    serve({
      "/api/organizations": {
        ok: true,
        organizations: [{ id: "org-1", name: "Nandi Associates", role: "owner" }],
      },
    });
    const plan = await planAction({
      kind: "invite-member",
      email: "ravi@example.com",
    });

    expect(isProblem(plan)).toBe(false);
    if (isProblem(plan) || plan.kind !== "invite-member") return;
    expect(plan.orgId).toBe("org-1");
    // Nothing was said about a role, so the plan shows the one it will use.
    expect(plan.role).toBe("member");
    expect(plan.rows).toEqual([
      { label: "Email", value: "ravi@example.com" },
      { label: "Role", value: "member — can work on boards and tasks" },
      { label: "Organization", value: "Nandi Associates" },
    ]);
    expect(plan.note).toContain("sends a real email to ravi@example.com");
    expect(plan.note).toContain("Nothing is sent until you confirm");
  });

  it("does not offer to invite when the asker is not allowed to", async () => {
    serve({
      "/api/organizations": {
        ok: true,
        organizations: [{ id: "org-1", name: "Nandi Associates", role: "member" }],
      },
    });
    const plan = await planAction({
      kind: "invite-member",
      email: "ravi@example.com",
      role: "admin",
    });

    expect(isProblem(plan)).toBe(true);
    if (!isProblem(plan)) return;
    expect(plan.problem).toContain("Only an owner or an admin can invite");
    expect(plan.href).toBe("/settings/team");
  });

  it("will not choose which organization an invitation comes from", async () => {
    serve({
      "/api/organizations": {
        ok: true,
        organizations: [
          { id: "org-1", name: "Nandi Associates", role: "owner" },
          { id: "org-2", name: "Gowda & Co", role: "admin" },
        ],
      },
    });
    const plan = await planAction({
      kind: "invite-member",
      email: "ravi@example.com",
    });

    expect(isProblem(plan)).toBe(true);
    if (!isProblem(plan)) return;
    expect(plan.problem).toContain("Nandi Associates, Gowda & Co");
  });

  it("does not guess when the boards cannot be read", async () => {
    serve({ "/api/boards": { ok: false, error: "Unauthorized" } }, 401);
    const plan = await planAction({ kind: "create-task", title: "Call the vendor" });

    expect(isProblem(plan)).toBe(true);
    if (!isProblem(plan)) return;
    expect(plan.problem).toContain("could not read your boards");
  });
});

describe("runPlan", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates the board and reports what was made", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ ok: true, board: { id: "board-9", name: "Site Work" } }),
          { status: 201, headers: { "content-type": "application/json" } }
        )
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await runPlan({
      kind: "create-board",
      title: "Create a board",
      rows: [],
      note: "",
      confirmLabel: "Create board",
      name: "Site Work",
    });

    const [url, init] = vi.mocked(fetchMock).mock.calls[0];
    expect(url).toBe("/api/boards");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ name: "Site Work" });
    expect(result.ok).toBe(true);
    expect(result.message).toContain('Created the board "Site Work"');
    expect(result.href).toBe("/board/board-9");
  });

  it("sends the task to the board and column that were confirmed", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, task: { id: "t1" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await runPlan({
      kind: "create-task",
      title: "Add a task",
      rows: [],
      note: "",
      confirmLabel: "Add task",
      taskTitle: "Call the vendor",
      boardId: "board-1",
      boardName: "Site Work",
      columnId: "col-1",
      columnName: "To Do",
    });

    expect(JSON.parse(String(vi.mocked(fetchMock).mock.calls[0][1]?.body))).toEqual({
      boardId: "board-1",
      columnId: "col-1",
      title: "Call the vendor",
    });
    expect(result.message).toBe('Added "Call the vendor" to To Do on Site Work.');
  });

  it("adds the column to the board that was confirmed", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ ok: true, column: { id: "c9", name: "Review", position: 3 } }),
          { status: 201, headers: { "content-type": "application/json" } }
        )
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await runPlan({
      kind: "create-column",
      title: "Add a column",
      rows: [],
      note: "",
      confirmLabel: "Add column",
      columnName: "Review",
      boardId: "board-1",
      boardName: "Site Work",
    });

    const [url, init] = vi.mocked(fetchMock).mock.calls[0];
    expect(url).toBe("/api/boards/board-1/columns");
    expect(JSON.parse(String(init?.body))).toEqual({ name: "Review" });
    expect(result.message).toBe('Added the column "Review" to Site Work.');
  });

  it("sends the invitation to the address that was confirmed", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, invitation: { id: "inv-1" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await runPlan({
      kind: "invite-member",
      title: "Invite someone",
      rows: [],
      note: "",
      confirmLabel: "Send invitation",
      email: "ravi@example.com",
      role: "member",
      orgId: "org-1",
      orgName: "Nandi Associates",
    });

    const [url, init] = vi.mocked(fetchMock).mock.calls[0];
    expect(url).toBe("/api/organizations/org-1/invitations");
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "ravi@example.com",
      role: "member",
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Invited ravi@example.com to Nandi Associates");
    expect(result.href).toBe("/settings/team");
  });

  it("does not claim an email went out when the request never arrived", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      })
    );

    const result = await runPlan({
      kind: "invite-member",
      title: "Invite someone",
      rows: [],
      note: "",
      confirmLabel: "Send invitation",
      email: "ravi@example.com",
      role: "member",
      orgId: "org-1",
      orgName: "Nandi Associates",
    });

    expect(result.ok).toBe(false);
    expect(result.message).toContain("no invitation was sent");
  });

  it("passes on the reason it failed rather than claiming success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ ok: false, error: "Board name too long" }), {
            status: 400,
            headers: { "content-type": "application/json" },
          })
      )
    );

    const result = await runPlan({
      kind: "create-board",
      title: "Create a board",
      rows: [],
      note: "",
      confirmLabel: "Create board",
      name: "x".repeat(200),
    });

    expect(result.ok).toBe(false);
    expect(result.message).toBe("Board name too long");
  });

  it("says nothing was created when the request never arrived", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      })
    );

    const result = await runPlan({
      kind: "create-board",
      title: "Create a board",
      rows: [],
      note: "",
      confirmLabel: "Create board",
      name: "Site Work",
    });

    expect(result.ok).toBe(false);
    expect(result.message).toContain("nothing was created");
  });
});
