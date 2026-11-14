"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppMutation } from "@/lib/hooks/useAppMutation";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { itemsChangedElsewhere } from "@/app/catalogue/products-and-services/items-store";
import type { BillingRegistration, GstStatus } from "@/lib/billing/registrations";
import type { SeriesSummary } from "@/lib/billing/series-server";
import type { BillingSettings, SeriesDocType } from "@/lib/billing/settings";
import type {
  BillingDocType,
  BillingDocument,
  BillingDocumentSummary,
  BillingPayment,
  SellerSnapshot,
} from "@/lib/billing/types";
import { documentFileName } from "@/lib/billing/types";
import type { BillingDocumentInput, BillingPaymentInput } from "@/lib/billing/validation";
import type { CopyKind } from "./templates/model";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";

export const billingKeys = {
  all: ["billing"] as const,
  documents: (type: BillingDocType, filters: DocumentFilters) =>
    [...billingKeys.all, "documents", type, filters] as const,
  document: (id: string) => [...billingKeys.all, "document", id] as const,
  payments: (filters: PaymentFilters) => [...billingKeys.all, "payments", filters] as const,
  summary: () => [...billingKeys.all, "summary"] as const,
  settings: () => [...billingKeys.all, "settings"] as const,
  items: () => [...billingKeys.all, "items"] as const,
};

export interface DocumentFilters {
  status?: string;
  q?: string;
  from?: string;
  to?: string;
  fy?: string;
}

/** How many documents fall under each list tab. */
export type DocumentCounts = Partial<
  Record<"all" | "draft" | "cancelled" | "active" | "paid" | "partial" | "unpaid" | "overdue" | "open" | "converted" | "declined", number>
>;

export interface PaymentFilters {
  from?: string;
  to?: string;
  mode?: string;
}

export interface BillingItemOption {
  id: string;
  type: string;
  name: string;
  hsn: string | null;
  unit: string | null;
  taxRate: string;
  sellingPrice: string | null;
  priceIncludesTax: boolean;
}

export interface PaymentRow extends BillingPayment {
  documentNumber: string;
  customerName: string;
}

export interface BillingSummary {
  salesFy: string;
  salesMonth: string;
  taxFy: string;
  invoicesFy: number;
  outstanding: string;
  overdue: string;
  overdueCount: number;
  receivedFy: string;
  openQuotations: number;
  openQuotationValue: string;
}

function qs(params: Record<string, string | undefined>) {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) search.set(k, v);
  const s = search.toString();
  return s ? `?${s}` : "";
}

export function useBillingDocuments(type: BillingDocType, filters: DocumentFilters) {
  return useQuery({
    queryKey: billingKeys.documents(type, filters),
    queryFn: async () => {
      const data = await apiClient.get<{ documents: BillingDocumentSummary[]; counts?: DocumentCounts }>(
        `${API.BILLING_DOCUMENTS}${qs({ type, ...filters })}`,
        "Could not load documents"
      );
      return { documents: data.documents, counts: data.counts ?? {} };
    },
    placeholderData: (previous) => previous,
  });
}

export function useBillingDocument(id: string | undefined) {
  return useQuery({
    queryKey: billingKeys.document(id ?? ""),
    enabled: !!id,
    queryFn: async () => {
      const data = await apiClient.get<{ document: BillingDocument }>(
        API.BILLING_DOCUMENT(id!),
        "Could not load the document"
      );
      return data.document;
    },
  });
}

export function useBillingSummary() {
  return useQuery({
    queryKey: billingKeys.summary(),
    queryFn: () =>
      apiClient.get<{ fy: string; summary: BillingSummary; recent: BillingDocumentSummary[] }>(
        API.BILLING_SUMMARY,
        "Could not load the billing summary"
      ),
  });
}

export function useBillingPayments(filters: PaymentFilters) {
  return useQuery({
    queryKey: billingKeys.payments(filters),
    queryFn: async () => {
      const data = await apiClient.get<{ payments: PaymentRow[] }>(
        `${API.BILLING_PAYMENTS}${qs({ ...filters })}`,
        "Could not load payments"
      );
      return data.payments;
    },
  });
}

export interface BillingSettingsResponse {
  settings: BillingSettings;
  seller: SellerSnapshot;
  /** The organization profile's logo URL, printed when Billing has none of its own. */
  profileLogoUrl: string | null;
  registrations: BillingRegistration[];
  gstStatus: GstStatus;
  /** The company profile says reverse charge can apply to its supplies. */
  reverseChargeAllowed: boolean;
  fy: string;
  /** Every number series, with the number each gives next this financial year. */
  series: SeriesSummary[];
  /** What the next document of each type would be numbered, on the primary GSTIN's default prefix. */
  nextNumbers: Partial<Record<BillingDocType, string>>;
  canEdit: boolean;
  canManage: boolean;
}

export function useBillingSettings() {
  return useQuery({
    queryKey: billingKeys.settings(),
    queryFn: () => apiClient.get<BillingSettingsResponse>(API.BILLING_SETTINGS, "Could not load billing settings"),
  });
}

export function useBillingItems() {
  return useQuery({
    queryKey: billingKeys.items(),
    queryFn: async () => {
      const data = await apiClient.get<{ items: BillingItemOption[] }>(
        API.BILLING_ITEMS,
        "Could not load items"
      );
      return data.items;
    },
  });
}

/** Everything billing shows depends on everything else, so any change refreshes it all. */
function useInvalidateBilling() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: billingKeys.all });
}

export function useSaveDocument(type: BillingDocType, id?: string) {
  const invalidate = useInvalidateBilling();
  return useAppMutation({
    mutationFn: (input: BillingDocumentInput) =>
      id
        ? apiClient.put<{ id: string }>(API.BILLING_DOCUMENT(id), input, "Could not save")
        : apiClient.post<{ id: string }>(
            `${API.BILLING_DOCUMENTS}?type=${type}`,
            input,
            "Could not save"
          ),
    onSuccess: () => invalidate(),
    // No toast on error: the editor shows it inline, beside the save buttons.
  });
}

export function useDocumentAction(id: string) {
  const invalidate = useInvalidateBilling();
  const queryClient = useQueryClient();
  return useAppMutation({
    mutationFn: (action: "cancel" | "decline" | "reopen" | "issue" | "discard") =>
      apiClient.post<{ status: string; number?: string }>(
        API.BILLING_DOCUMENT_ACTIONS(id),
        { action },
        "Could not update the document"
      ),
    onSuccess: (_res, action) => {
      invalidate();
      // A discarded draft may have been a shop order's invoice; the order shows it.
      if (action === "discard") void queryClient.invalidateQueries({ queryKey: ["marketplace", "order"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** A document's PDF, made on the server, saved under its number. */
export function useDownloadPdf() {
  return useAppMutation({
    mutationFn: async ({ doc, copies }: { doc: Pick<BillingDocument, "id" | "number">; copies: CopyKind[] }) => {
      const file = await apiClient.blob(API.BILLING_DOCUMENT_PDF(doc.id, copies), "Could not download the PDF");
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${documentFileName(doc.number)}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** Export a document in GST-compatible JSON, Excel or XML. */
export function useExportDocument() {
  return useAppMutation({
    mutationFn: async ({
      doc,
      format,
      kind,
    }: {
      doc: Pick<BillingDocument, "id" | "number">;
      format: "json" | "excel" | "xml";
      kind?: "einvoice" | "gstr1";
    }) => {
      const ext = format === "excel" ? "xlsx" : format;
      const suffix = format === "json" && kind === "gstr1" ? "gstr1" : "gst";
      const file = await apiClient.blob(
        API.BILLING_DOCUMENT_EXPORT(doc.id, format, kind),
        `Could not download ${format.toUpperCase()}`
      );
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${documentFileName(doc.number)}-${suffix}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useConvertQuotation(id: string) {
  const invalidate = useInvalidateBilling();
  return useAppMutation({
    mutationFn: () =>
      apiClient.post<{ id: string }>(API.BILLING_DOCUMENT_CONVERT(id), undefined, "Could not convert"),
    onSuccess: () => invalidate(),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDuplicateDocument() {
  const invalidate = useInvalidateBilling();
  return useAppMutation({
    mutationFn: (id: string) =>
      apiClient.post<{ ok: boolean; id: string; number?: string }>(
        API.BILLING_DOCUMENT_DUPLICATE(id),
        undefined,
        "Could not duplicate"
      ),
    onSuccess: () => invalidate(),
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useUpdateDocumentDate(id: string) {
  const invalidate = useInvalidateBilling();
  return useAppMutation({
    mutationFn: (input: { issueDate: string; dueDate?: string | null }) =>
      apiClient.patch<{ ok: boolean; id: string; issueDate: string; dueDate: string | null }>(
        API.BILLING_DOCUMENT_DATE(id),
        input,
        "Could not update document date"
      ),
    onSuccess: () => {
      invalidate();
      toast.success("Document date updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useRecordPayment(documentId: string) {
  const invalidate = useInvalidateBilling();
  return useAppMutation({
    mutationFn: (input: BillingPaymentInput) =>
      apiClient.post(API.BILLING_DOCUMENT_PAYMENTS(documentId), input, "Could not record the payment"),
    onSuccess: () => {
      invalidate();
      toast.success("Payment recorded");
    },
    // No toast on error: the payment drawer shows it inline.
  });
}

export function useDeletePayment() {
  const invalidate = useInvalidateBilling();
  return useAppMutation({
    mutationFn: (paymentId: string) =>
      apiClient.delete(API.BILLING_PAYMENT(paymentId), "Could not delete the payment"),
    onSuccess: () => {
      invalidate();
      toast.success("Payment deleted");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/**
 * Add a product or service to the catalogue from the invoice editor. The
 * catalogue keeps whole records, so this writes one the catalogue screens can
 * open and edit like any other.
 */
export function useCreateCatalogueItem() {
  const queryClient = useQueryClient();
  return useAppMutation({
    mutationFn: async (record: GoodsServiceRecord) => {
      await apiClient.post(API.CATALOGUE_ITEMS_BATCH, { upserts: [record] }, "Could not add the item");
      return record;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: billingKeys.items() });
      // Products & Services keeps its own copy, outside react-query.
      itemsChangedElsewhere();
      toast.success("Item added to Products & Services");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useSetNextNumber() {
  const invalidate = useInvalidateBilling();
  return useAppMutation({
    mutationFn: (input: { docType: SeriesDocType; prefixId: string; nextNumber: number }) =>
      apiClient.put<{ number: string }>(API.BILLING_SERIES, input, "Could not set the next number"),
    onSuccess: (data) => {
      invalidate();
      toast.success(`The next number is ${data.number}`);
    },
    // No toast on error: the row shows it inline.
  });
}

export type GstAnswer = { registered: true; gstin: string } | { registered: false };

export function useGstAnswer() {
  const invalidate = useInvalidateBilling();
  return useAppMutation({
    mutationFn: (answer: GstAnswer) => apiClient.post(API.BILLING_GST_ANSWER, answer, "Could not save your answer"),
    onSuccess: () => invalidate(),
    // No toast on error: the question card shows it inline.
  });
}

export function useSaveBillingSettings() {
  const invalidate = useInvalidateBilling();
  return useAppMutation({
    mutationFn: (settings: BillingSettings) =>
      apiClient.put(API.BILLING_SETTINGS, settings, "Could not save billing settings"),
    onSuccess: () => {
      invalidate();
      toast.success("Billing settings saved");
    },
    // No toast on error: the settings form shows it inline.
  });
}
