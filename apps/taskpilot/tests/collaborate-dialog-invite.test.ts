// @vitest-environment jsdom
import { createElement } from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CollaborateDialog } from "@/components/collaborators/CollaborateDialog";

// The Collaborate dialog: pick a connected partner, or invite one that is not connected yet by email.

const base = {
  open: true,
  onOpenChange: () => {},
  defaultColumns: [
    { name: "To Do", columnKind: "backlog" as const },
    { name: "Done", columnKind: "done" as const },
  ],
  infoText: "Collaborate with a partner.",
  onSubmit: async () => {},
};

describe("Collaborate dialog: invite by email", () => {
  afterEach(() => cleanup());

  it("offers 'Invite by email' next to the partner list and sends the lowercased address", async () => {
    const onInvite = vi.fn(async () => {});
    render(createElement(CollaborateDialog, { ...base, candidateOrgs: [{ id: "org-b", name: "Beta" }], onInvite }));

    await userEvent.click(screen.getByTestId("collaborate-invite-by-email"));
    const send = screen.getByRole("button", { name: /send invitation/i });
    expect(send.hasAttribute("disabled")).toBe(true);

    await userEvent.type(screen.getByLabelText(/email address/i), "Ravi@BuildCo.test");
    await userEvent.click(send);
    expect(onInvite).toHaveBeenCalledWith({ email: "ravi@buildco.test" });

    // And back to the partner list.
    await userEvent.click(screen.getByRole("button", { name: /choose a partner instead/i }));
    expect(screen.getByLabelText(/partner organization/i)).toBeTruthy();
  });

  it("opens straight on the invitation when there is no partner to pick", () => {
    render(createElement(CollaborateDialog, { ...base, candidateOrgs: [], onInvite: async () => {} }));
    expect(screen.getByLabelText(/email address/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /choose a partner instead/i })).toBeNull();
  });

  it("continuing a stopped collaboration never offers an invitation", () => {
    render(
      createElement(CollaborateDialog, { ...base, mode: "continue", candidateOrgs: [{ id: "org-b", name: "Beta" }], onInvite: async () => {} })
    );
    expect(screen.queryByTestId("collaborate-invite-by-email")).toBeNull();
  });
});

describe("Collaborate dialog: find an organization", () => {
  afterEach(() => cleanup());

  it("searches the directory by name or code and sends a request to the organization chosen", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, organizations: [{ id: "org-z", name: "Zenith Builders", organizationCode: "ZEN-01" }] }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const onInvite = vi.fn(async () => {});
    render(
      createElement(CollaborateDialog, { ...base, candidateOrgs: [{ id: "org-b", name: "Beta" }], onInvite, inviterOrgId: "org-a" })
    );
    await userEvent.click(screen.getByTestId("collaborate-invite-by-email"));
    // Opens on "Find organization" when the inviting organization is known.
    await userEvent.type(screen.getByLabelText(/organization name or code/i), "zen");
    const option = await screen.findByRole("option", { name: /zenith builders/i });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/api/organizations/org-a/collaboration-directory?q=zen");
    await userEvent.click(option);
    await userEvent.click(screen.getByRole("button", { name: /send request/i }));
    expect(onInvite).toHaveBeenCalledWith({ organization: { id: "org-z", name: "Zenith Builders", organizationCode: "ZEN-01" } });
    vi.unstubAllGlobals();
  });

  it("asks for at least three characters before searching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(CollaborateDialog, { ...base, candidateOrgs: [], onInvite: async () => {}, inviterOrgId: "org-a" }));
    await userEvent.type(screen.getByLabelText(/organization name or code/i), "ze");
    expect(screen.getByText(/at least 3 characters/i)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("a name that looks like a code (\"HR 360\") is still searched and found, with no code hint", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, organizations: [{ id: "org-h", name: "HR 360 Consulting", organizationCode: "IN4821773091526" }] }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(CollaborateDialog, { ...base, candidateOrgs: [], onInvite: async () => {}, inviterOrgId: "org-a" }));
    await userEvent.type(screen.getByLabelText(/organization name or code/i), "HR 360");
    expect(await screen.findByRole("option", { name: /hr 360 consulting/i })).toBeTruthy();
    expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain("collaboration-directory?q=HR%20360");
    expect(screen.queryByText(/enter the full 15-character code/i)).toBeNull();
    vi.unstubAllGlobals();
  });

  it("part of a code that finds nothing explains that the full code is needed", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, organizations: [] }) }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(CollaborateDialog, { ...base, candidateOrgs: [], onInvite: async () => {}, inviterOrgId: "org-a" }));
    await userEvent.type(screen.getByLabelText(/organization name or code/i), "IN 4821");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain("collaboration-directory?q=IN%204821");
    expect(await screen.findByText(/enter the full 15-character code/i)).toBeTruthy();
    expect(await screen.findByText(/no organization found/i)).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
