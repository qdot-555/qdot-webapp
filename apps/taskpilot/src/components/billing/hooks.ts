"use client";

import { useCallback, useSyncExternalStore } from "react";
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
import { documentFileName, type GstTreatment } from "@/lib/billing/types";
import type { BillingDocumentInput, BillingPaymentInput } from "@/lib/billing/validation";
import type { CopyKind } from "./templates/model";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import { saveBlob } from "@/lib/save-file";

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
  Record<
    | "all"
    | "draft"
    | "cancelled"
    | "active"
    | "paid"
    | "partial"
    | "unpaid"
    | "overdue"
    | "open"
    | "converted"
    | "declined"
    | "delivered"
    | "returned"
    | "toReturn",
    number
  >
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
  /** A 0% item's GST treatment, copied onto the line. */
  gstTreatment?: GstTreatment | null;
}

export interface PaymentRow extends BillingPayment {
  documentNumber: string;
  customerName: string;
  currency?: string;
  exchangeRate?: string;
}

export interface ExchangeRateLookup {
  currency: string;
  base: string;
  quote: "INR";
  rate: string;
  date: string;
  source: "fixed" | "fbil" | "frankfurter";
}

export async function fetchExchangeRate(currency: string, date?: string): Promise<ExchangeRateLookup> {
  const qsParams = new URLSearchParams({ currency });
  if (date) qsParams.set("date", date);
  return apiClient.get<ExchangeRateLookup>(
    `${API.BILLING_EXCHANGE_RATE}?${qsParams.toString()}`,
    "Could not fetch exchange rate"
  );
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
  /** Delivery challans issued and not yet returned, invoiced or cancelled. */
  openChallans: number;
  challansToReturn: number;
  challansReturnOverdue: number;
  /** Delivered on a sale (approval, liquid gas, others) and waiting for the invoice. */
  challansToInvoice: number;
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
    staleTime: 15_000,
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
    staleTime: 30_000,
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
    staleTime: 30_000,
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
    staleTime: 15_000,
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
    staleTime: 60_000,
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
    staleTime: 60_000,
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

export type DocumentActionName = "cancel" | "decline" | "reopen" | "issue" | "discard" | "deliver" | "return";

/** An action, alone or with what a delivery or return records. */
export type DocumentActionInput =
  | DocumentActionName
  | { action: DocumentActionName; date?: string; receivedBy?: string; note?: string };

export function useDocumentAction(id: string) {
  const invalidate = useInvalidateBilling();
  const queryClient = useQueryClient();
  return useAppMutation({
    mutationFn: (input: DocumentActionInput) =>
      apiClient.post<{ status: string; number?: string }>(
        API.BILLING_DOCUMENT_ACTIONS(id),
        typeof input === "string" ? { action: input } : input,
        "Could not update the document"
      ),
    onSuccess: (_res, input) => {
      invalidate();
      // A discarded draft may have been a shop order's invoice; the order shows it.
      if (input === "discard") void queryClient.invalidateQueries({ queryKey: ["marketplace", "order"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

type DownloadKey = string;
const activeDownloads = new Set<DownloadKey>();
const downloadListeners = new Set<() => void>();

function notifyDownloadListeners() {
  downloadListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore observer exceptions
    }
  });
}

/** Reactive hook to check if any document or a specific format/document is actively downloading. */
export function useIsDocumentDownloading(docId?: string, format?: string, kind?: string): boolean {
  return useSyncExternalStore(
    (callback) => {
      downloadListeners.add(callback);
      return () => {
        downloadListeners.delete(callback);
      };
    },
    () => {
      if (!docId) return activeDownloads.size > 0;
      if (!format) {
        const prefix = `${docId}:`;
        for (const key of activeDownloads) {
          if (key.startsWith(prefix)) return true;
        }
        return false;
      }
      const key = `${docId}:${format}:${kind ?? ""}`;
      return activeDownloads.has(key);
    },
    () => false
  );
}

export interface DownloadDocumentOptions {
  doc: Pick<BillingDocument, "id" | "number">;
  format: "pdf" | "excel" | "json" | "xml";
  kind?: "einvoice" | "gstr1";
  copies?: CopyKind[];
}

/** Core download routine with debouncing, multi-click prevention and Sonner toast lifecycle. */
export async function triggerDocumentDownload({
  doc,
  format,
  kind,
  copies,
}: DownloadDocumentOptions): Promise<void> {
  const key = `${doc.id}:${format}:${kind ?? ""}`;
  if (activeDownloads.has(key)) return; // Guard against concurrent rapid double-clicks

  activeDownloads.add(key);
  notifyDownloadListeners();

  const docName = doc.number || "Invoice";
  let loadingMsg = "";
  let successMsg = "";
  let downloadUrl = "";
  let fileName = "";

  if (format === "pdf") {
    loadingMsg = `Preparing PDF (${docName})…`;
    fileName = `${documentFileName(doc.number)}.pdf`;
    downloadUrl = API.BILLING_DOCUMENT_PDF(doc.id, copies ?? ["original"]);
  } else {
    const ext = format === "excel" ? "xlsx" : format;
    const suffix = format === "json" && kind === "gstr1" ? "gstr1" : "gst";
    fileName = `${documentFileName(doc.number)}-${suffix}.${ext}`;
    downloadUrl = API.BILLING_DOCUMENT_EXPORT(doc.id, format, kind);

    if (format === "excel") loadingMsg = `Generating GST Excel (${docName})…`;
    else if (format === "xml") loadingMsg = `Generating GST XML (${docName})…`;
    else if (kind === "gstr1") loadingMsg = `Generating GSTR-1 JSON (${docName})…`;
    else loadingMsg = `Generating e-Invoice JSON (${docName})…`;
  }
  successMsg = `Downloaded ${fileName}`;

  const toastId = toast.loading(loadingMsg);

  try {
    const { blob, warnings } = await apiClient.file(downloadUrl, undefined, `Could not download ${format.toUpperCase()}`);
    saveBlob(blob, fileName);

    toast.success(successMsg, { id: toastId });
    // e.g. a non-GST item on an e-invoice: the file is made, but check before uploading.
    for (const w of warnings) toast.warning(w, { duration: 12000 });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : `Failed to download ${format.toUpperCase()}`;
    toast.error(msg, { id: toastId });
    throw e;
  } finally {
    activeDownloads.delete(key);
    notifyDownloadListeners();
  }
}

/** A document's PDF, made on the server, saved under its number. */
export function useDownloadPdf() {
  return useAppMutation({
    mutationFn: async ({ doc, copies }: { doc: Pick<BillingDocument, "id" | "number">; copies: CopyKind[] }) => {
      return triggerDocumentDownload({ doc, format: "pdf", copies });
    },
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
      return triggerDocumentDownload({ doc, format, kind });
    },
  });
}

/** Unified document download hook returning methods and active download status. */
export function useDocumentDownload() {
  const isDownloading = useIsDocumentDownloading();
  const download = useCallback((opts: DownloadDocumentOptions) => {
    return triggerDocumentDownload(opts);
  }, []);
  return {
    download,
    isDownloading,
    useIsDownloading: useIsDocumentDownloading,
  };
}

/** Turn an open quotation, or an open or delivered challan, into an invoice. */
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
