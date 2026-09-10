// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  GOODS_SERVICES_ACCESS_KEY,
  addEmails,
  canManageAccess,
  canOpenGoodsServices,
  goodsServicesPermissions,
  isEmail,
  normalizeEmail,
  readAccess,
  removeEmail,
  writeAccess,
} from "@/lib/marketplace/access";
import AccessDialog from "@/app/catalogue/products-and-services/AccessDialog";
import ShopClient from "@/app/marketplace/shop/ShopClient";
import ShopTopBar from "@/app/marketplace/shop/ShopTopBar";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
  // The bar carries the shop's search box, which asks where it is standing.
  usePathname: () => "/marketplace/shop",
}));

describe("normalizeEmail / isEmail", () => {
  it("ignores padding and case when comparing", () => {
    expect(normalizeEmail("  Ravi@Company.COM ")).toBe("ravi@company.com");
  });

  it("accepts an ordinary address", () => {
    expect(isEmail("ravi@company.com")).toBe(true);
    expect(isEmail(" Ravi@Company.co.in ")).toBe(true);
  });

  it("rejects anything that is not one", () => {
    for (const bad of ["ravi", "ravi@", "@company.com", "ravi@company", ""]) {
      expect(isEmail(bad)).toBe(false);
    }
  });
});

describe("readAccess", () => {
  it("reads the list from its key", () => {
    const access = readAccess({
      [GOODS_SERVICES_ACCESS_KEY]: {
        emails: ["b@x.com", "a@x.com"],
        updatedAt: "2026-01-01T00:00:00.000Z",
        updatedBy: "boss@x.com",
      },
    });
    expect(access.emails).toEqual(["a@x.com", "b@x.com"]);
    expect(access.updatedBy).toBe("boss@x.com");
  });

  it("normalizes and dedupes what was stored", () => {
    const access = readAccess({
      [GOODS_SERVICES_ACCESS_KEY]: { emails: [" A@X.com", "a@x.com"] },
    });
    expect(access.emails).toEqual(["a@x.com"]);
  });

  it("reads a missing, empty or malformed blob as nobody added yet", () => {
    for (const settings of [
      null,
      undefined,
      {},
      "not an object",
      { [GOODS_SERVICES_ACCESS_KEY]: null },
      { [GOODS_SERVICES_ACCESS_KEY]: "yes" },
      { [GOODS_SERVICES_ACCESS_KEY]: { emails: "a@x.com" } },
    ]) {
      expect(readAccess(settings).emails).toEqual([]);
    }
  });

  it("drops non-string entries instead of throwing", () => {
    const access = readAccess({
      [GOODS_SERVICES_ACCESS_KEY]: { emails: ["a@x.com", 7, null] },
    });
    expect(access.emails).toEqual(["a@x.com"]);
  });
});

describe("writeAccess", () => {
  it("keeps other settings keys", () => {
    const next = writeAccess(
      { theme: "dark", limits: { seats: 5 } },
      { emails: ["a@x.com"] }
    );
    expect(next.theme).toBe("dark");
    expect(next.limits).toEqual({ seats: 5 });
    expect(next[GOODS_SERVICES_ACCESS_KEY]).toEqual({ emails: ["a@x.com"] });
  });

  it("replaces an earlier list rather than appending to it", () => {
    const first = writeAccess({}, { emails: ["a@x.com", "b@x.com"] });
    const second = writeAccess(first, { emails: ["a@x.com"] });
    expect(second[GOODS_SERVICES_ACCESS_KEY]).toEqual({ emails: ["a@x.com"] });
  });

  it("starts from an empty object when settings is not one", () => {
    expect(writeAccess(null, { emails: [] })).toEqual({
      [GOODS_SERVICES_ACCESS_KEY]: { emails: [] },
    });
  });

  it("survives a round trip through readAccess", () => {
    const settings = writeAccess({ other: 1 }, { emails: ["b@x.com", "a@x.com"] });
    expect(readAccess(settings).emails).toEqual(["a@x.com", "b@x.com"]);
  });
});

describe("addEmails / removeEmail", () => {
  it("adds, lower-cases and sorts", () => {
    expect(addEmails(["b@x.com"], [" Anu@X.com "])).toEqual([
      "anu@x.com",
      "b@x.com",
    ]);
  });

  it("does not add the same address twice", () => {
    expect(addEmails(["a@x.com"], ["A@X.com"])).toEqual(["a@x.com"]);
  });

  it("drops additions that are not addresses", () => {
    expect(addEmails([], ["ravi", "a@x.com"])).toEqual(["a@x.com"]);
  });

  it("adds several at once", () => {
    expect(addEmails([], ["c@x.com", "a@x.com", "b@x.com"])).toEqual([
      "a@x.com",
      "b@x.com",
      "c@x.com",
    ]);
  });

  it("removes ignoring case, and leaves the rest alone", () => {
    expect(removeEmail(["a@x.com", "b@x.com"], "A@X.COM")).toEqual(["b@x.com"]);
  });

  it("is a no-op when the address is not on the list", () => {
    expect(removeEmail(["a@x.com"], "z@x.com")).toEqual(["a@x.com"]);
  });
});

describe("canManageAccess", () => {
  it("is the owner and the admins", () => {
    expect(canManageAccess("owner")).toBe(true);
    expect(canManageAccess("admin")).toBe(true);
  });

  it("is nobody else", () => {
    expect(canManageAccess("member")).toBe(false);
    expect(canManageAccess("viewer")).toBe(false);
    expect(canManageAccess(null)).toBe(false);
  });
});

describe("canOpenGoodsServices", () => {
  const allowedEmails = ["allowed@x.com"];

  it("lets an owner or admin in even when the list is empty", () => {
    for (const role of ["owner", "admin"] as const) {
      expect(
        canOpenGoodsServices({ role, email: "boss@x.com", allowedEmails: [] })
      ).toBe(true);
    }
  });

  it("keeps a member or viewer out when they are not on the list", () => {
    for (const role of ["member", "viewer"] as const) {
      expect(
        canOpenGoodsServices({ role, email: "other@x.com", allowedEmails })
      ).toBe(false);
    }
  });

  it("lets a member in once their address is on the list", () => {
    expect(
      canOpenGoodsServices({
        role: "member",
        email: "allowed@x.com",
        allowedEmails,
      })
    ).toBe(true);
  });

  it("matches the address ignoring case and padding", () => {
    expect(
      canOpenGoodsServices({
        role: "viewer",
        email: " Allowed@X.com ",
        allowedEmails: ["ALLOWED@x.com"],
      })
    ).toBe(true);
  });

  it("allows a personal workspace, where there is nobody to keep out", () => {
    expect(
      canOpenGoodsServices({ role: null, email: "me@x.com", allowedEmails: [] })
    ).toBe(true);
  });

  it("refuses when there is no signed-in address at all", () => {
    expect(
      canOpenGoodsServices({ role: "owner", email: null, allowedEmails })
    ).toBe(false);
  });
});

describe("goodsServicesPermissions", () => {
  const allowedEmails = ["allowed@x.com"];

  it("gives an owner or admin everything, including the list itself", () => {
    for (const role of ["owner", "admin"] as const) {
      expect(
        goodsServicesPermissions({ role, email: "boss@x.com", allowedEmails: [] })
      ).toEqual({ view: true, edit: true, purge: true, manageAccess: true });
    }
  });

  it("lets an allowed member edit, but not delete for good", () => {
    expect(
      goodsServicesPermissions({
        role: "member",
        email: "allowed@x.com",
        allowedEmails,
      })
    ).toEqual({ view: true, edit: true, purge: false, manageAccess: false });
  });

  it("keeps an allowed viewer to reading", () => {
    expect(
      goodsServicesPermissions({
        role: "viewer",
        email: "allowed@x.com",
        allowedEmails,
      })
    ).toEqual({ view: true, edit: false, purge: false, manageAccess: false });
  });

  it("grants nothing at all to someone who is not on the list", () => {
    expect(
      goodsServicesPermissions({
        role: "member",
        email: "other@x.com",
        allowedEmails,
      })
    ).toEqual({ view: false, edit: false, purge: false, manageAccess: false });
  });

  it("gives a personal workspace the run of its own catalogue", () => {
    expect(
      goodsServicesPermissions({ role: null, email: "me@x.com", allowedEmails: [] })
    ).toEqual({ view: true, edit: true, purge: true, manageAccess: false });
  });
});

describe("catalogue link", () => {
  it("offers the catalogue to someone who may open it", () => {
    // On the bar above the shop, which is where the way back to the catalogue
    // lives now.
    render(React.createElement(ShopTopBar, { canOpenCatalogue: true }));
    expect(screen.getByText("Manage catalogue")).toBeTruthy();
  });

  it("hides it from a buyer who may not", () => {
    render(React.createElement(ShopTopBar, { canOpenCatalogue: false }));
    expect(screen.queryByText("Manage catalogue")).toBeNull();
  });

  it("keeps it out of the empty shop for a buyer as well", () => {
    render(React.createElement(ShopClient, { canOpenCatalogue: false }));
    // The empty state's link points at the same page, so it answers to the same
    // permission.
    expect(screen.queryByText("Open Products & Services")).toBeNull();
  });
});

describe("AccessDialog", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    refresh.mockClear();
    fetchMock.mockReset();
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return Promise.resolve({
          ok: true,
          json: async () => ({ ok: true, emails: [] }),
        });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          ok: true,
          emails: ["anu@x.com"],
          members: [
            { email: "ravi@x.com", displayName: "Ravi", role: "member" },
            { email: "anu@x.com", displayName: "Anu", role: "member" },
          ],
        }),
      });
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function open(initialEmails: string[] = ["anu@x.com"]) {
    const user = userEvent.setup();
    render(React.createElement(AccessDialog, { initialEmails }));
    await user.click(screen.getByRole("button", { name: /Manage access/ }));
    await screen.findByText("Who can open Products & Services");
    return user;
  }

  it("shows the list the server has when it opens", async () => {
    await open();
    await waitFor(() => expect(screen.getByText("anu@x.com")).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith("/api/marketplace/access");
  });

  it("adds a typed address to the list", async () => {
    const user = await open();
    await user.type(
      screen.getByLabelText("Email address to allow"),
      "ravi@x.com"
    );
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(screen.getByText("ravi@x.com")).toBeTruthy());
  });

  it("will not add something that is not an address", async () => {
    const user = await open();
    await user.type(screen.getByLabelText("Email address to allow"), "ravi");
    await user.click(screen.getByRole("button", { name: "Add" }));
    // The draft is kept so it can be corrected rather than retyped.
    expect(
      (screen.getByLabelText("Email address to allow") as HTMLInputElement).value
    ).toBe("ravi");
    expect(screen.queryByText("ravi")).toBeNull();
  });

  it("removes an address", async () => {
    const user = await open();
    await waitFor(() => expect(screen.getByText("anu@x.com")).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Remove anu@x.com" }));
    await waitFor(() =>
      expect(
        screen.getByText("No one added yet — only owners and admins can open it.")
      ).toBeTruthy()
    );
  });

  it("offers org members who are not allowed yet, and not those who are", async () => {
    await open();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /ravi@x.com/ })).toBeTruthy()
    );
    // anu@x.com is already on the list, so she is only in the list, not the chips.
    expect(screen.getAllByText("anu@x.com")).toHaveLength(1);
  });

  it("adds a member from the chip beside their address", async () => {
    const user = await open();
    const chip = await screen.findByRole("button", { name: /ravi@x.com/ });
    await user.click(chip);
    await waitFor(() =>
      expect(screen.getAllByText("ravi@x.com").length).toBeGreaterThan(0)
    );
  });

  it("saves the whole list and asks the pages to look again", async () => {
    const user = await open();
    await waitFor(() => expect(screen.getByText("anu@x.com")).toBeTruthy());
    await user.type(
      screen.getByLabelText("Email address to allow"),
      "ravi@x.com"
    );
    await user.click(screen.getByRole("button", { name: "Add" }));
    await user.click(screen.getByRole("button", { name: "Save access" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const put = fetchMock.mock.calls.find(
      (call) => (call[1] as RequestInit | undefined)?.method === "PUT"
    );
    expect(put).toBeTruthy();
    expect(JSON.parse((put![1] as RequestInit).body as string)).toEqual({
      emails: ["anu@x.com", "ravi@x.com"],
    });
  });

  it("can save an empty list, which leaves only owners and admins", async () => {
    const user = await open();
    await waitFor(() => expect(screen.getByText("anu@x.com")).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Remove anu@x.com" }));
    await user.click(screen.getByRole("button", { name: "Save access" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const put = fetchMock.mock.calls.find(
      (call) => (call[1] as RequestInit | undefined)?.method === "PUT"
    );
    expect(JSON.parse((put![1] as RequestInit).body as string)).toEqual({
      emails: [],
    });
  });

  it("offers nothing to save until something is edited", async () => {
    const user = await open();
    await waitFor(() => expect(screen.getByText("anu@x.com")).toBeTruthy());

    // An admin who opened the dialog to look should not be able to write their
    // name against a list they did not change.
    const save = screen.getByRole("button", { name: "Save access" });
    expect(save.hasAttribute("disabled")).toBe(true);

    await user.type(screen.getByLabelText("Email address to allow"), "ravi@x.com");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
  });

  it("forgets edits that were abandoned rather than saved", async () => {
    // The second open cannot reach the server, so what the dialog shows is
    // whatever it kept — which has to be the saved list, not the abandoned edit.
    let gets = 0;
    fetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, emails: [] }) });
      }
      gets += 1;
      if (gets > 1) return Promise.reject(new Error("offline"));
      return Promise.resolve({
        ok: true,
        json: async () => ({ ok: true, emails: ["anu@x.com"], members: [] }),
      });
    });

    const user = await open();
    await waitFor(() => expect(screen.getByText("anu@x.com")).toBeTruthy());
    await user.type(screen.getByLabelText("Email address to allow"), "ravi@x.com");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(screen.getByText("ravi@x.com")).toBeTruthy());

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: /Manage access/ }));
    await screen.findByText("Who can open Products & Services");

    await waitFor(() => expect(screen.getByText("anu@x.com")).toBeTruthy());
    expect(screen.queryByText("ravi@x.com")).toBeNull();
  });

  it("says when the list was last changed, and by whom", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: async () => ({
          ok: true,
          emails: ["anu@x.com"],
          members: [],
          updatedAt: "2026-03-04T09:00:00.000Z",
          updatedBy: "admin@x.com",
        }),
      })
    );

    await open();
    await waitFor(() =>
      expect(screen.getByText(/Last changed .* by admin@x.com/)).toBeTruthy()
    );
  });
});
