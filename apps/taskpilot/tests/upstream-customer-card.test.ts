// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { TaskCustomersSection } from "@/components/customers/TaskCustomersSection";

// The collaborator's Customers section: its delegating organization shown with the same card as
// a customer (name, company line, email, GSTIN, phone QR), read only.

afterEach(cleanup);

describe("delegating organization card", () => {
  it("shows the organization's details like a customer card, without opening a detail sheet", () => {
    render(
      createElement(TaskCustomersSection, {
        customers: [],
        upstreamOrganization: {
          name: "apple",
          companyName: "Apple Industries Pvt Ltd",
          email: "accounts@apple.example",
          phoneNumber: "+91 90000 00001",
          gstin: "29ABCDE1234F1Z5",
        },
      })
    );
    const card = within(screen.getByTestId("upstream-customer"));
    expect(card.getByText("apple")).toBeTruthy();
    expect(card.getByText("Apple Industries Pvt Ltd")).toBeTruthy();
    expect(card.getByText("Shared this task with you")).toBeTruthy();
    expect(card.getByRole("link", { name: /accounts@apple\.example/ }).getAttribute("href")).toBe("mailto:accounts@apple.example");
    expect(card.getByText("29ABCDE1234F1Z5")).toBeTruthy();
    expect(card.queryByRole("button", { name: /view apple details/i })).toBeNull();
    expect(screen.queryByText("No customers linked")).toBeNull();
  });

  it("missing details read as on a customer card (No email / No GSTIN), name only is enough", () => {
    render(createElement(TaskCustomersSection, { customers: [], upstreamOrganization: { name: "3rd party" } }));
    const card = within(screen.getByTestId("upstream-customer"));
    expect(card.getByText("3rd party")).toBeTruthy();
    expect(card.getByText("No email")).toBeTruthy();
    expect(card.getByText("No GSTIN")).toBeTruthy();
  });

  it("real customers still open their detail sheet", () => {
    const opened: string[] = [];
    render(
      createElement(TaskCustomersSection, {
        customers: [{ id: "c1", customerName: "Bran", companyName: "RMC", email: "b@x.example", phoneNumber: "+91 90000 00000", gstin: null }],
        onViewCustomer: (id: string) => opened.push(id),
      })
    );
    screen.getByRole("button", { name: /view bran details/i }).click();
    expect(opened).toEqual(["c1"]);
    expect(screen.getByText("RMC")).toBeTruthy();
    expect(screen.getByText("No GSTIN")).toBeTruthy();
  });
});
