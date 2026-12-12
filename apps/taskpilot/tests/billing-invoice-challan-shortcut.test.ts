// @vitest-environment jsdom
import { createElement } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DocumentEditor } from "@/components/billing/DocumentEditor";
import { DocumentView } from "@/components/billing/DocumentView";
import { sampleDocument } from "@/lib/billing/sample";
import { DEFAULT_BILLING_SETTINGS } from "@/lib/billing/settings";
import type { BillingDocument } from "@/lib/billing/types";

let activeDoc: BillingDocument = sampleDocument();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/hooks/useCustomers", () => ({
  useCustomers: () => ({ data: [], isLoading: false }),
  useCreateCustomer: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));

vi.mock("@/components/billing/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/billing/hooks")>();
  return {
    ...actual,
    useBillingDocument: () => ({ data: activeDoc, isLoading: false, isFetching: false, error: null }),
    useBillingSettings: () => ({
      isLoading: false,
      data: {
        settings: DEFAULT_BILLING_SETTINGS,
        seller: { name: "Test Co", gstin: "29AABCT1234F1Z5", stateCode: "29" },
        profileLogoUrl: null,
        registrations: [
          { id: null, gstin: "29AABCT1234F1Z5", stateCode: "29", label: "Primary", eInvoiceApplicable: false },
        ],
        gstStatus: "registered",
        reverseChargeAllowed: false,
        fy: "2026-27",
        series: [],
        nextNumbers: { invoice: "INV/26-27/0001", delivery_challan: "DC/26-27/0001" },
        canEdit: true,
        canManage: true,
      },
    }),
    useBillingItems: () => ({ data: [], isLoading: false }),
    useSaveDocument: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useCreateCatalogueItem: () => ({ isPending: false, mutateAsync: vi.fn() }),
    useDocumentAction: () => ({ isPending: false, mutate: vi.fn() }),
    useConvertQuotation: () => ({ isPending: false, mutate: vi.fn() }),
    useDeletePayment: () => ({ isPending: false, mutate: vi.fn() }),
    useDuplicateDocument: () => ({ isPending: false, mutate: vi.fn() }),
    useDownloadPdf: () => ({ isPending: false, mutate: vi.fn() }),
    useExportDocument: () => ({ isPending: false, mutate: vi.fn() }),
    useIsDocumentDownloading: () => false,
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

function renderWithClient(node: ReturnType<typeof createElement>) {
  const qc = new QueryClient();
  return render(createElement(QueryClientProvider, { client: qc }, node));
}

describe("delivery challan shortcut under invoice copies", () => {
  it("shows Delivery challan link alongside Customer/Transport/Supplier copies on an active invoice", () => {
    activeDoc = { ...sampleDocument(), id: "inv-123", docType: "invoice", status: "active" };
    renderWithClient(createElement(DocumentView, { id: "inv-123", type: "invoice" }));

    expect(screen.getByText("Transport")).toBeTruthy();
    expect(screen.getByText("Supplier")).toBeTruthy();
    const link = screen.getByRole("link", { name: /^Delivery challan$/i });
    expect(link.getAttribute("href")).toBe("/billing/delivery-challans/new?invoice=inv-123");
  });

  it("hides the Delivery challan shortcut on draft invoices, cancelled invoices, and challans", () => {
    activeDoc = { ...sampleDocument(), id: "inv-draft", docType: "invoice", status: "draft" };
    const { unmount } = renderWithClient(createElement(DocumentView, { id: "inv-draft", type: "invoice" }));
    expect(screen.queryByRole("link", { name: /^Delivery challan$/i })).toBeNull();
    unmount();

    activeDoc = { ...sampleDocument(), id: "inv-cancel", docType: "invoice", status: "cancelled" };
    const cancelRender = renderWithClient(createElement(DocumentView, { id: "inv-cancel", type: "invoice" }));
    expect(screen.queryByRole("link", { name: /^Delivery challan$/i })).toBeNull();
    cancelRender.unmount();

    activeDoc = {
      ...sampleDocument(),
      id: "dc-1",
      docType: "delivery_challan",
      status: "open",
      challanType: "job_work",
      returnable: true,
    };
    const challanRender = renderWithClient(createElement(DocumentView, { id: "dc-1", type: "delivery_challan" }));
    expect(screen.queryByRole("link", { name: /^Delivery challan$/i })).toBeNull();
    challanRender.unmount();
  });

  it("pre-fills DocumentEditor for delivery_challan from an issued invoice", () => {
    const invoice = sampleDocument();
    renderWithClient(createElement(DocumentEditor, { type: "delivery_challan", fromInvoice: invoice }));

    const refInput = screen.getByDisplayValue(invoice.number) as HTMLInputElement;
    expect(refInput).toBeTruthy();
    expect(screen.getByDisplayValue("Cotton shirt")).toBeTruthy();
    expect(screen.getByDisplayValue("Leather wallet")).toBeTruthy();
    expect(screen.getByDisplayValue("Alteration service")).toBeTruthy();
    expect(screen.getByText(/SKD\/CKD or lots against an invoice/)).toBeTruthy();
  });
});
