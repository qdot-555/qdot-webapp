// @vitest-environment jsdom
import { createElement } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CurrencyFields } from "@/components/billing/editor/CurrencyFields";
import { DocumentEditor } from "@/components/billing/DocumentEditor";
import { DEFAULT_BILLING_SETTINGS } from "@/lib/billing/settings";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/hooks/useCustomers", () => ({
  useCustomers: () => ({ data: [], isLoading: false }),
  useCreateCustomer: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

vi.mock("@/components/billing/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/billing/hooks")>();
  return {
    ...actual,
    useBillingSettings: () => ({
      isLoading: false,
      data: {
        settings: DEFAULT_BILLING_SETTINGS,
        seller: { name: "Test Co", gstin: "29AABCT1234F1Z5", stateCode: "29" },
        profileLogoUrl: null,
        registrations: [{ id: null, gstin: "29AABCT1234F1Z5", stateCode: "29", label: "Primary", eInvoiceApplicable: false }],
        gstStatus: "registered",
        reverseChargeAllowed: false,
        fy: "2026-27",
        series: [],
        nextNumbers: { invoice: "INV/26-27/0001" },
        canEdit: true,
        canManage: true,
      },
    }),
    useBillingItems: () => ({ data: [], isLoading: false }),
    useSaveDocument: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useCreateCatalogueItem: () => ({ isPending: false, mutateAsync: vi.fn() }),
  };
});

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView = vi.fn();
});

describe("CurrencyFields & DocumentEditor UI", () => {
  it("renders currency selector and lists foreign currencies when opened", () => {
    const onCurrencyChange = vi.fn();
    render(
      createElement(CurrencyFields, {
        currency: "INR",
        onCurrencyChange,
        exchangeRate: "1",
        onExchangeRateChange: vi.fn(),
        rateInfo: null,
        rateError: null,
        loadingRate: false,
        onRefreshRate: vi.fn(),
        currencyLocked: false,
        rateLocked: false,
        label: "Invoice",
      })
    );

    const trigger = screen.getByRole("combobox");
    expect(trigger.textContent).toContain("INR");
    fireEvent.click(trigger);

    const usd = screen.getByText(/USD — US Dollar/);
    expect(usd).toBeTruthy();
    expect(screen.getByText(/EUR — Euro/)).toBeTruthy();
    expect(screen.getByText(/GBP — British Pound/)).toBeTruthy();

    fireEvent.click(usd);
    expect(onCurrencyChange).toHaveBeenCalledWith("USD");
  });

  it("renders Currency picker inside DocumentEditor for a new invoice", () => {
    const qc = new QueryClient();
    render(
      createElement(
        QueryClientProvider,
        { client: qc },
        createElement(DocumentEditor, { type: "invoice" })
      )
    );

    const label = screen.getByText("Currency");
    expect(label).toBeTruthy();
    expect(screen.getByText(/INR — Indian Rupee/)).toBeTruthy();
  });
});
