import { describe, expect, it, vi } from "vitest";
import { createLocalMentionSearch, createTaskMentionSearch } from "@/components/mentions/search";

const members = [
  { userId: "u1", displayName: "Jane Doe", avatarUrl: null },
  { userId: "u2", displayName: "John Smith", avatarUrl: "a.png" },
];
const customers = [
  { id: "c1", customerName: "Acme", companyName: "Acme Inc", email: "a@acme.com", userId: "pu1" },
  { id: "c2", customerName: "Globex", companyName: null, email: "g@globex.com", userId: null },
];

describe("createLocalMentionSearch", () => {
  it("returns all when query is empty, categorized correctly", async () => {
    const search = createLocalMentionSearch(members, customers);
    const res = await search("");
    expect(res.members).toHaveLength(2);
    expect(res.customers).toHaveLength(2);
    expect(res.members[0]).toMatchObject({ type: "member", id: "u1", label: "Jane Doe" });
    expect(res.customers[0]).toMatchObject({ type: "customer", id: "c1", label: "Acme" });
  });

  it("filters members by display name (case-insensitive)", async () => {
    const search = createLocalMentionSearch(members, customers);
    const res = await search("jane");
    expect(res.members.map((m) => m.id)).toEqual(["u1"]);
  });

  it("filters customers by company and email", async () => {
    const search = createLocalMentionSearch(members, customers);
    expect((await search("inc")).customers.map((c) => c.id)).toEqual(["c1"]);
    expect((await search("globex.com")).customers.map((c) => c.id)).toEqual(["c2"]);
  });

  it("flags portal access from linked userId", async () => {
    const search = createLocalMentionSearch(members, customers);
    const res = await search("");
    expect(res.customers.find((c) => c.id === "c1")?.hasPortalAccess).toBe(true);
    expect(res.customers.find((c) => c.id === "c2")?.hasPortalAccess).toBe(false);
  });

  it("respects the limit per category", async () => {
    const search = createLocalMentionSearch(members, customers, 1);
    const res = await search("");
    expect(res.members).toHaveLength(1);
    expect(res.customers).toHaveLength(1);
  });
});

describe("createTaskMentionSearch", () => {
  it("asks the server for the audience being composed, and caches per audience", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      return { ok: true, json: async () => ({ ok: true, members: [], customers: [] }) } as Response;
    });
    const taskId = "11111111-1111-1111-1111-111111111111";
    await createTaskMentionSearch(taskId, 6, "customer")("ja");
    await createTaskMentionSearch(taskId, 6, "internal")("ja");
    await createTaskMentionSearch(taskId, 6)("ja");
    vi.unstubAllGlobals();
    expect(urls[0]).toContain("audience=customer");
    expect(urls[1]).toContain("audience=internal");
    expect(urls[2]).not.toContain("audience=");
  });
});
