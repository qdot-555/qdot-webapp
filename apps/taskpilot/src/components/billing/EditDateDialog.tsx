"use client";

import { useState } from "react";
import { Calendar, AlertCircle } from "lucide-react";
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
import { useUpdateDocumentDate } from "./hooks";

export interface DateEditableDoc {
  id: string;
  number: string;
  docType: string;
  status: string;
  fy?: string;
  issueDate: string;
  dueDate?: string | null;
}

/**
 * Bounds for an Indian Financial Year (e.g. "2026-27" -> 2026-04-01 to 2027-03-31).
 */
function fyBounds(fy?: string): { min: string; max: string; label: string } | null {
  if (!fy || !/^\d{4}-\d{2}$/.test(fy)) return null;
  const startYear = parseInt(fy.slice(0, 4), 10);
  const endYear = startYear + 1;
  return {
    min: `${startYear}-04-01`,
    max: `${endYear}-03-31`,
    label: `FY ${fy} (01 Apr ${startYear} – 31 Mar ${endYear})`,
  };
}

export function EditDateDialog({
  doc,
  open,
  onOpenChange,
}: {
  doc: DateEditableDoc;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [issueDate, setIssueDate] = useState(doc.issueDate);
  const [dueDate, setDueDate] = useState(doc.dueDate ?? "");
  const [error, setError] = useState<string | null>(null);

  const update = useUpdateDocumentDate(doc.id);

  // Fill the form each time the dialog opens or the document's dates change.
  // Done while rendering, so the dialog never paints the previous values.
  const [shownFor, setShownFor] = useState({ open, issueDate: doc.issueDate, dueDate: doc.dueDate });
  if (shownFor.open !== open || shownFor.issueDate !== doc.issueDate || shownFor.dueDate !== doc.dueDate) {
    setShownFor({ open, issueDate: doc.issueDate, dueDate: doc.dueDate });
    if (open) {
      setIssueDate(doc.issueDate);
      setDueDate(doc.dueDate ?? "");
      setError(null);
    }
  }

  const isDraft = doc.status === "draft";
  const bounds = !isDraft ? fyBounds(doc.fy) : null;
  const isInvoice = doc.docType === "invoice";
  const isChallan = doc.docType === "delivery_challan";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!issueDate) {
      setError("Please select an issue date.");
      return;
    }

    if (dueDate && dueDate < issueDate) {
      setError("Due date cannot be before the issue date.");
      return;
    }

    if (bounds) {
      if (issueDate < bounds.min || issueDate > bounds.max) {
        setError(`${doc.number} belongs to ${bounds.label}. The issue date must remain within this year.`);
        return;
      }
    }

    try {
      await update.mutateAsync({
        issueDate,
        dueDate: dueDate.trim() ? dueDate.trim() : null,
      });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update date");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              Edit {isInvoice ? "Invoice" : isChallan ? "Challan" : "Document"} Date
            </DialogTitle>
            <DialogDescription>
              Update the issue date or payment due date for {doc.number || "this document"}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {bounds && (
              <div className="rounded-lg bg-muted/60 p-2.5 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">Financial Year Restriction: </span>
                Issued documents must stay within {bounds.label}.
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-2">
              <label htmlFor="edit-issue-date" className="text-sm font-medium">
                Issue Date <span className="text-destructive">*</span>
              </label>
              <Input
                id="edit-issue-date"
                type="date"
                value={issueDate}
                min={bounds?.min}
                max={bounds?.max}
                onChange={(e) => setIssueDate(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="edit-due-date" className="text-sm font-medium">
                {isInvoice ? "Payment Due Date" : isChallan ? "Return By" : "Valid Until"}
              </label>
              <Input
                id="edit-due-date"
                type="date"
                value={dueDate}
                min={issueDate || undefined}
                onChange={(e) => setDueDate(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">Optional. Must be on or after the issue date.</p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={update.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? <LoadingSpinner size="sm" className="mr-1.5" /> : null}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
