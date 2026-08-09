import { describe, expect, it } from "vitest";
import { filterCustomers, sortCustomersByName, toCustomerLite } from "@/lib/customer-lite";
import type { CustomerData } from "@/lib/validations";

function makeCustomer(
  overrides: Partial<CustomerData> & Pick<CustomerData, "id" | "customerName">
): CustomerData {
  return {
    orgId: "org-1",
    workspaceId: "ws-1",
    phoneNumber: "9999999999",
    email: "test@example.com",
    isActive: true,
    createdByUserId: "user-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    companyName: null,
    companyAddress: null,
    companyPhone: null,
    gstin: null,
    openingBalance: null,
    balanceType: null,
    ...overrides,
  };
}

describe("toCustomerLite", () => {
  it("maps customer fields to the lite shape", () => {
    expect(
      toCustomerLite(
        makeCustomer({
          id: "c-1",
          customerName: "Acme",
          email: "acme@example.com",
          companyName: "Acme Pvt Ltd",
          gstin: "29ABCDE1234F1Z5",
        })
      )
    ).toEqual({
      id: "c-1",
      customerName: "Acme",
      email: "acme@example.com",
      phoneNumber: "9999999999",
      companyName: "Acme Pvt Ltd",
      gstin: "29ABCDE1234F1Z5",
    });
  });
});

describe("sortCustomersByName", () => {
  it("sorts customers alphabetically by name", () => {
    const sorted = sortCustomersByName([
      toCustomerLite(makeCustomer({ id: "2", customerName: "Zeta Corp" })),
      toCustomerLite(makeCustomer({ id: "1", customerName: "Alpha Inc" })),
    ]);

    expect(sorted.map((customer) => customer.customerName)).toEqual(["Alpha Inc", "Zeta Corp"]);
  });
});

describe("filterCustomers", () => {
  const customers = [
    toCustomerLite(
      makeCustomer({
        id: "1",
        customerName: "Ravi Kumar",
        email: "ravi@example.com",
        companyName: "Kumar Associates",
        gstin: "29ABCDE1234F1Z5",
      })
    ),
    toCustomerLite(
      makeCustomer({
        id: "2",
        customerName: "Priya Shah",
        email: "priya@example.com",
        companyName: "Shah Exports",
        gstin: null,
      })
    ),
  ];

  it("returns all customers for an empty query", () => {
    expect(filterCustomers(customers, "")).toHaveLength(2);
  });

  it("matches customer name", () => {
    expect(filterCustomers(customers, "ravi")).toHaveLength(1);
    expect(filterCustomers(customers, "ravi")[0]?.id).toBe("1");
  });

  it("matches company name", () => {
    expect(filterCustomers(customers, "exports")).toHaveLength(1);
    expect(filterCustomers(customers, "exports")[0]?.id).toBe("2");
  });

  it("matches gstin", () => {
    expect(filterCustomers(customers, "29abcde")).toHaveLength(1);
    expect(filterCustomers(customers, "29abcde")[0]?.id).toBe("1");
  });

  it("matches email", () => {
    expect(filterCustomers(customers, "priya@")).toHaveLength(1);
    expect(filterCustomers(customers, "priya@")[0]?.id).toBe("2");
  });
});
