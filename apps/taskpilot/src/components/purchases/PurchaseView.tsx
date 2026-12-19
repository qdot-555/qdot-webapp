"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, IndianRupee, Pencil, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { formatCurrency } from "@/lib/format-currency";
import { gstStateLabel } from "@/lib/billing/gst-states";
import { PAYMENT_MODES, paymentModeLabel, todayIst } from "@/lib/billing/types";
import { ITC_LABEL, PURCHASE_KIND_LABEL, PURCHASE_SUPPLY_LABEL, purchaseBalance } from "@/lib/purchases/types";
import { cn } from "@/lib/utils";
import { formatDate } from "@/components/billing/format";
import { purchaseKeys, usePurchase } from "./hooks";

const selectClass =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** "102026" → "Oct 2026". */
function fpLabel(fp: string) {
  const d = new Date(Date.UTC(Number(fp.slice(2)), Number(fp.slice(0, 2)) - 1, 1));
  return d.toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
}

export function PurchaseView({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data, isLoading, error } = usePurchase(id);
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState(todayIst());
  const [mode, setMode] = useState("bank_transfer");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  if (isLoading) return <Skeleton className="h-96 rounded-xl" />;
  if (error || !data) {
    return (
      <div className="rounded-xl border p-6 text-sm">
        <p className="text-destructive">{error instanceof Error ? error.message : "That bill was not found."}</p>
        <Link href="/billing/purchases" className="mt-2 inline-block underline">
          Back to purchases
        </Link>
      </div>
    );
  }
  const b = data.bill;
  const canEdit = data.canEdit;
  const balance = purchaseBalance(b);
  const tax = Number(b.igstTotal) + Number(b.cgstTotal) + Number(b.sgstTotal) + Number(b.cessTotal);

  const refresh = () => qc.invalidateQueries({ queryKey: purchaseKeys.all });

  const recordPayment = async () => {
    setBusy("pay");
    try {
      await apiClient.post(API.BILLING_PURCHASE_PAYMENTS(b.id), { amount, paidOn, mode, reference: reference || null }, "Could not record the payment");
      toast.success("Payment recorded");
      setPaying(false);
      setAmount("");
      setReference("");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not record the payment");
    } finally {
      setBusy(null);
    }
  };

  const removePayment = async (paymentId: string) => {
    if (!window.confirm("Remove this payment?")) return;
    setBusy(paymentId);
    try {
      await apiClient.delete(API.BILLING_PURCHASE_PAYMENT(b.id, paymentId), "Could not remove the payment");
      toast.success("Payment removed");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove the payment");
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    const draft = b.status === "draft";
    if (!window.confirm(draft ? "Delete this draft?" : "Cancel this bill? It will no longer count in purchases or GSTR-3B.")) return;
    setBusy("remove");
    try {
      await apiClient.delete(API.BILLING_PURCHASE(b.id), "Could not remove the bill");
      toast.success(draft ? "Draft deleted" : "Bill cancelled");
      await refresh();
      if (draft) router.push("/billing/purchases");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove the bill");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back to purchases">
            <Link href="/billing/purchases">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h2 className="text-lg font-semibold">
              {PURCHASE_KIND_LABEL[b.kind]} {b.billNumber}
            </h2>
            <p className="text-sm text-muted-foreground">
              {b.vendor.name} · {formatDate(b.billDate)}
              {b.status !== "active" && (
                <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-medium capitalize">{b.status}</span>
              )}
            </p>
          </div>
        </div>
        {canEdit && b.status !== "cancelled" && (
          <div className="flex flex-wrap gap-2">
            {b.kind === "bill" && b.status === "active" && balance > 0 && (
              <Button onClick={() => { setPaying(true); setAmount(String(balance)); }}>
                <IndianRupee className="mr-1.5 h-4 w-4" /> Record payment
              </Button>
            )}
            <Button variant="outline" asChild>
              <Link href={`/billing/purchases/${b.id}/edit`}>
                <Pencil className="mr-1.5 h-4 w-4" /> Edit
              </Link>
            </Button>
            <Button variant="outline" onClick={remove} disabled={busy === "remove"}>
              {b.status === "draft" ? <Trash2 className="mr-1.5 h-4 w-4" /> : <XCircle className="mr-1.5 h-4 w-4" />}
              {b.status === "draft" ? "Delete draft" : "Cancel bill"}
            </Button>
          </div>
        )}
      </div>

      {paying && (
        <div className="grid gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 sm:grid-cols-5 sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="pay-amount">Amount</Label>
            <Input id="pay-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pay-date">Paid on</Label>
            <Input id="pay-date" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pay-mode">Mode</Label>
            <select id="pay-mode" className={selectClass} value={mode} onChange={(e) => setMode(e.target.value)}>
              {PAYMENT_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pay-ref">Reference</Label>
            <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UTR, cheque no." />
          </div>
          <div className="flex gap-2">
            <Button onClick={recordPayment} disabled={busy === "pay"}>
              {busy === "pay" && <LoadingSpinner size="sm" className="mr-2" />}
              Save
            </Button>
            <Button variant="ghost" onClick={() => setPaying(false)}>
              Close
            </Button>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
            <Detail label="Supplier">
              <div className="font-medium">{b.vendor.name}</div>
              {b.vendor.gstin && <div className="font-mono text-xs">{b.vendor.gstin}</div>}
              {b.vendor.stateCode && <div className="text-xs text-muted-foreground">{gstStateLabel(b.vendor.stateCode)}</div>}
            </Detail>
            <Detail label="Billed to">
              <div className="font-mono text-sm">{b.gstin ?? "No GSTIN"}</div>
              <div className="text-xs text-muted-foreground">Place of supply: {gstStateLabel(b.placeOfSupply)}</div>
            </Detail>
            <Detail label="Type">
              {PURCHASE_SUPPLY_LABEL[b.supplyType]}
              {b.reverseCharge && <div className="text-xs text-amber-700 dark:text-amber-400">Reverse charge: you pay the GST</div>}
            </Detail>
            <Detail label="Input tax credit">
              {ITC_LABEL[b.itc]}
              {b.itc !== "not_claimed" && <div className="text-xs text-muted-foreground">In GSTR-3B for {fpLabel(b.itcPeriod)}</div>}
            </Detail>
            {b.kind === "bill" && <Detail label="Pay by">{formatDate(b.dueDate)}</Detail>}
            {b.notes && <Detail label="Notes">{b.notes}</Detail>}
          </section>

          <section className="overflow-hidden rounded-xl border bg-card">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Item</th>
                    <th className="px-4 py-2.5">HSN/SAC</th>
                    <th className="px-4 py-2.5 text-right">Qty</th>
                    <th className="px-4 py-2.5 text-right">Price</th>
                    <th className="px-4 py-2.5 text-right">Taxable</th>
                    <th className="px-4 py-2.5 text-right">GST</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {b.lines.map((l, i) => (
                    <tr key={i}>
                      <td className="px-4 py-2.5 font-medium">{l.name}</td>
                      <td className="px-4 py-2.5 font-mono text-xs">{l.hsn ?? "—"}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{l.quantity}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(l.unitPrice)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(l.taxableValue)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{l.taxRate}%</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatCurrency(l.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border bg-card p-4">
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Taxable value</dt>
              <dd className="text-right tabular-nums">{formatCurrency(b.taxableTotal)}</dd>
              {Number(b.igstTotal) !== 0 && (
                <>
                  <dt className="text-muted-foreground">IGST</dt>
                  <dd className="text-right tabular-nums">{formatCurrency(b.igstTotal)}</dd>
                </>
              )}
              {Number(b.cgstTotal) !== 0 && (
                <>
                  <dt className="text-muted-foreground">CGST</dt>
                  <dd className="text-right tabular-nums">{formatCurrency(b.cgstTotal)}</dd>
                  <dt className="text-muted-foreground">SGST</dt>
                  <dd className="text-right tabular-nums">{formatCurrency(b.sgstTotal)}</dd>
                </>
              )}
              {Number(b.cessTotal) !== 0 && (
                <>
                  <dt className="text-muted-foreground">Cess</dt>
                  <dd className="text-right tabular-nums">{formatCurrency(b.cessTotal)}</dd>
                </>
              )}
              {Number(b.roundOff) !== 0 && (
                <>
                  <dt className="text-muted-foreground">Round off</dt>
                  <dd className="text-right tabular-nums">{formatCurrency(b.roundOff)}</dd>
                </>
              )}
              <dt className="border-t pt-1.5 font-semibold">{b.reverseCharge ? "Payable to supplier" : "Total"}</dt>
              <dd className="border-t pt-1.5 text-right font-semibold tabular-nums">{formatCurrency(b.total)}</dd>
              {b.kind === "bill" && b.status === "active" && (
                <>
                  <dt className="text-muted-foreground">Paid</dt>
                  <dd className="text-right tabular-nums">{formatCurrency(b.amountPaid)}</dd>
                  <dt className={cn("font-medium", balance > 0 && "text-amber-700 dark:text-amber-400")}>Left to pay</dt>
                  <dd className={cn("text-right font-medium tabular-nums", balance > 0 && "text-amber-700 dark:text-amber-400")}>
                    {formatCurrency(String(balance))}
                  </dd>
                </>
              )}
              {b.itc !== "not_claimed" && tax > 0 && (
                <>
                  <dt className="pt-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                    {b.itc === "blocked" ? "Tax (blocked)" : "Input tax credit"}
                  </dt>
                  <dd className="pt-1.5 text-right text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatCurrency(String(tax))}
                  </dd>
                </>
              )}
            </dl>
          </section>

          {b.kind === "bill" && (
            <section className="rounded-xl border bg-card p-4">
              <h3 className="text-sm font-semibold">Payments to supplier</h3>
              {b.payments.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">None yet.</p>
              ) : (
                <ul className="mt-2 divide-y text-sm">
                  {b.payments.map((pay) => (
                    <li key={pay.id} className="flex items-center justify-between gap-2 py-2">
                      <div>
                        <div className="font-medium tabular-nums">{formatCurrency(pay.amount)}</div>
                        <div className="text-xs text-muted-foreground">
                          {formatDate(pay.paidOn)} · {paymentModeLabel(pay.mode)}
                          {pay.reference ? ` · ${pay.reference}` : ""}
                        </div>
                      </div>
                      {canEdit && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Remove payment"
                          disabled={busy === pay.id}
                          onClick={() => removePayment(pay.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm">{children}</div>
    </div>
  );
}
