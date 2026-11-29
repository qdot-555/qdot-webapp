"use client";

import { useState } from "react";
import { PackageCheck, Truck, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { formatCurrency } from "@/lib/format-currency";
import { challanInfo, isReturnOverdue, transportDocLabel, transportModeLabel } from "@/lib/billing/challan";
import { gstStateLabel } from "@/lib/billing/gst-states";
import { EWAY_BILL_THRESHOLD, todayIst, type BillingDocument } from "@/lib/billing/types";
import { formatDate } from "./format";
import type { DocumentActionInput } from "./hooks";

/** Where the goods are, what moves them, and what the e-way bill needs. */
export function ChallanFacts({ doc }: { doc: BillingDocument }) {
  const info = challanInfo(doc.challanType);
  const t = doc.transport;
  const d = doc.delivery;
  const jobWorkInterState = doc.challanType === "job_work" && doc.isInterstate;
  const eway = t?.ewayBillNumber
    ? t.ewayBillNumber
    : jobWorkInterState
      ? "Required: job work to another State"
      : Number(doc.total) > EWAY_BILL_THRESHOLD
        ? "Required above ₹50,000"
        : "Not required under ₹50,000";
  const overdue = isReturnOverdue(doc);
  const rows: Array<[string, string, string?]> = [
    ["Purpose", info.label],
    ["Value of goods", formatCurrency(doc.total)],
    ["GST", doc.supplyType === "bill_of_supply" ? "Not charged" : doc.isInterstate ? "IGST" : "CGST + SGST"],
    ["Place of supply", gstStateLabel(doc.placeOfSupply)],
    ["Returnable", doc.returnable ? (doc.dueDate ? `Yes, by ${formatDate(doc.dueDate)}` : "Yes") : "No"],
  ];
  if (overdue) rows.push(["Return", "Overdue", "text-red-600 dark:text-red-400"]);
  if (d?.deliveredOn) rows.push(["Delivered", `${formatDate(d.deliveredOn)}${d.receivedBy ? ` · ${d.receivedBy}` : ""}`]);
  if (d?.returnedOn) rows.push(["Returned", `${formatDate(d.returnedOn)}${d.returnNote ? ` · ${d.returnNote}` : ""}`]);
  rows.push(["E-way bill", eway]);
  rows.push(["E-way bill sub-type", info.ewayBillSubType]);
  const mode = transportModeLabel(t?.mode);
  if (mode) rows.push(["Mode", mode]);
  if (t?.vehicleNumber) rows.push(["Vehicle", t.vehicleNumber]);
  if (t?.transporterName || t?.transporterId) {
    rows.push(["Transporter", [t.transporterName, t.transporterId].filter(Boolean).join(" · ")]);
  }
  if (t?.transportDocNumber) {
    rows.push([
      transportDocLabel(t.mode),
      t.transportDocDate ? `${t.transportDocNumber} · ${formatDate(t.transportDocDate)}` : t.transportDocNumber,
    ]);
  }

  return (
    <section className="rounded-xl border bg-card p-4 text-sm">
      <h3 className="flex items-center gap-2 font-semibold">
        <Truck className="h-4 w-4 text-primary" /> Delivery
      </h3>
      <dl className="mt-3 space-y-2">
        {rows.map(([label, value, tone]) => (
          <div key={label} className="flex items-start justify-between gap-3 border-b border-border/60 py-1 last:border-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={`text-right font-medium ${tone ?? ""}`}>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">{info.hint}</p>
    </section>
  );
}

/** Mark a challan delivered (who signed, when) or its goods returned (when, what). */
export function ChallanStepDialog({
  doc,
  step,
  onOpenChange,
  pending,
  onSubmit,
}: {
  doc: BillingDocument;
  step: "deliver" | "return" | null;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  onSubmit: (input: DocumentActionInput) => void;
}) {
  const today = todayIst();
  const [date, setDate] = useState(today);
  const [text, setText] = useState("");
  const [shownFor, setShownFor] = useState(step);
  if (shownFor !== step) {
    setShownFor(step);
    setDate(today);
    setText("");
  }
  const deliver = step === "deliver";
  const earliest = deliver ? doc.issueDate : (doc.delivery?.deliveredOn ?? doc.issueDate);
  const bad = !date || date < earliest || date > today;

  return (
    <Dialog open={!!step} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {deliver ? <PackageCheck className="h-5 w-5 text-primary" /> : <Undo2 className="h-5 w-5 text-primary" />}
            {deliver ? `Mark ${doc.number} delivered` : `Mark ${doc.number} returned`}
          </DialogTitle>
          <DialogDescription>
            {deliver
              ? "Record when the consignee received the goods, and who signed the challan."
              : "Record when the goods came back. A returned challan is closed and cannot be invoiced."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-sm font-medium">
            {deliver ? "Delivered on" : "Returned on"}
            <Input type="date" className="mt-1" value={date} min={earliest} max={today} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="block text-sm font-medium">
            {deliver ? "Received by" : "Note"} <span className="font-normal text-muted-foreground">(optional)</span>
            <Input
              className="mt-1"
              maxLength={deliver ? 120 : 500}
              placeholder={deliver ? "Name of the person who signed" : "What came back, or why"}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          {bad && date && (
            <p className="text-xs text-destructive">
              Pick a date from {formatDate(earliest)} to today.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={pending || bad}
            onClick={() =>
              onSubmit(
                deliver
                  ? { action: "deliver", date, receivedBy: text.trim() || undefined }
                  : { action: "return", date, note: text.trim() || undefined }
              )
            }
          >
            {pending && <LoadingSpinner size="sm" className="mr-1.5" />}
            {deliver ? "Mark delivered" : "Mark returned"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
