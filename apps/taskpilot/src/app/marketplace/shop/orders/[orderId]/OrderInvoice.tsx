"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useBillingSettings } from "@/components/billing/hooks";
import { DOC_TYPE_BASE } from "@/lib/billing/types";
import { isCancelled, type Order } from "../../orders";
import { useCreateOrderInvoice, useSavedOrder } from "../../order-sync";

/**
 * The invoice for an order: open its draft in billing, or view the one already
 * opened. Creating one is offered to people who can create invoices in this
 * workspace, on orders still placed.
 */
export default function OrderInvoice({ order }: { order: Order }) {
  const router = useRouter();
  const billing = useBillingSettings();
  const saved = useSavedOrder(order.id);
  const create = useCreateOrderInvoice();

  const invoiceId = saved.data?.billingDocumentId ?? null;
  if (invoiceId) {
    return (
      <Button variant="outline" className="gap-1.5" asChild>
        <Link href={`${DOC_TYPE_BASE.invoice}/${invoiceId}`}>
          <FileText className="h-4 w-4" aria-hidden />
          View invoice
        </Link>
      </Button>
    );
  }
  if (isCancelled(order) || !billing.data?.canEdit || saved.isLoading) return null;

  return (
    <Button
      type="button"
      className="gap-1.5"
      disabled={create.isPending}
      onClick={() =>
        create.mutate(order, {
          onSuccess: (res) => {
            if (res.created) toast.success("Draft invoice created");
            router.push(`${DOC_TYPE_BASE.invoice}/${res.id}${res.created ? "/edit" : ""}`);
          },
          onError: (e) => toast.error((e as Error).message),
        })
      }
    >
      {create.isPending ? <LoadingSpinner size="sm" /> : <FileText className="h-4 w-4" aria-hidden />}
      Create invoice
    </Button>
  );
}
