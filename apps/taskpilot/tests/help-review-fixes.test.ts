import { describe, expect, it } from "vitest";
import { billingQuestion } from "@/lib/help/billing-answer";
import { parseAction } from "@/lib/help/actions";
import { parseInvoiceRequest } from "@/lib/help/invoice-parse";

describe("billing figures do not take over other requests", () => {
  it("leaves requests to do something to the actions", () => {
    for (const q of ["Create a board for my sales team", "invite Ravi to the sales board", "please add a task to collect the cheque"]) {
      expect(billingQuestion(q), q).toBeNull();
    }
    expect(parseAction("Create a board for my sales team")?.kind).toBe("create-board");
  });

  it("does not read ordinary words as billing figures", () => {
    for (const q of ["my task is late", "I haven't received my invite email", "show my sales team", "our sales meeting is on monday", "show my overdue tasks", "how many tasks are overdue"]) {
      expect(billingQuestion(q), q).toBeNull();
    }
  });

  it("still reads the figure questions", () => {
    expect(billingQuestion("show my sales")).toEqual({ kind: "summary", focus: "sales" });
    expect(billingQuestion("show late payments")).toMatchObject({ focus: "overdue" });
    expect(billingQuestion("payments received this month")).toMatchObject({ focus: "received" });
    expect(billingQuestion("how much did we receive")).toMatchObject({ focus: "received" });
    expect(billingQuestion("how much gst did i collect")).toMatchObject({ focus: "tax" });
  });

  it("reads the outstanding total, not a customer called 'the amount'", () => {
    expect(billingQuestion("How much is the amount due?")).toEqual({ kind: "summary", focus: "collect" });
    expect(billingQuestion("how much is still pending?")).toEqual({ kind: "summary", focus: "collect" });
    expect(billingQuestion("how much does Ravi Traders owe?")).toEqual({ kind: "customer", name: "Ravi Traders" });
  });
});

describe("invoice requests typed quickly", () => {
  it("keeps two items apart when the space after a comma is left out", () => {
    const r = parseInvoiceRequest("create invoice for Ravi, Cement at 450,10 bags sand at 50");
    expect(r?.customer).toBe("Ravi");
    expect(r?.lines).toEqual([
      expect.objectContaining({ name: "Cement", price: "450" }),
      expect.objectContaining({ name: "sand", quantity: "10", price: "50" }),
    ]);
  });

  it("still joins grouped thousands", () => {
    expect(parseInvoiceRequest("create invoice for Ravi, 1 Generator at 1,25,000")?.lines[0]).toMatchObject({ price: "125000" });
    expect(parseInvoiceRequest("create invoice for Ravi, 2 Pump at 12,500")?.lines[0]).toMatchObject({ price: "12500" });
  });

  it("keeps a number that is part of the customer's name", () => {
    const r = parseInvoiceRequest("create invoice for Shop 24 Stores, 10 Cement at 450");
    expect(r?.customer).toBe("Shop 24 Stores");
    expect(r?.lines).toEqual([expect.objectContaining({ name: "Cement", quantity: "10", price: "450" })]);
  });

  it("still ends the name at the first item", () => {
    expect(parseInvoiceRequest("create invoice for Ravi Traders 10 bags cement at 450")?.customer).toBe("Ravi Traders");
    expect(parseInvoiceRequest("create invoice for Ravi Traders 10 Cement at 450, 5 sand at 50")?.customer).toBe("Ravi Traders");
    expect(parseInvoiceRequest("create invoice for Shop 24 Stores 10 Cement at 450")?.customer).toBe("Shop 24 Stores");
  });
});
