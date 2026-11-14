"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

interface ReasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  /** Collaborations always need a reason; both organizations see it. */
  required?: boolean;
  onConfirm: (reason: string) => Promise<void>;
}

/** Asks why before a collaboration is stopped, withdrawn or declined. */
export function ReasonDialog(props: ReasonDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  return (
    <Dialog open={props.open} onOpenChange={(next) => !submitting && props.onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        {/* Mounted on open, so every opening starts with an empty reason. */}
        {props.open && <ReasonForm {...props} submitting={submitting} setSubmitting={setSubmitting} />}
      </DialogContent>
    </Dialog>
  );
}

function ReasonForm({
  onOpenChange,
  title,
  description,
  confirmLabel,
  required = true,
  onConfirm,
  submitting,
  setSubmitting,
}: ReasonDialogProps & { submitting: boolean; setSubmitting: (v: boolean) => void }) {
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  const submit = async () => {
    if (required && !trimmed) return;
    setSubmitting(true);
    try {
      await onConfirm(trimmed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-destructive">
          <AlertTriangle className="h-5 w-5" />
          {title}
        </DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5">
        <label htmlFor="collaboration-reason" className="text-xs font-medium">
          Reason {required ? "" : "(optional)"}
        </label>
        <Textarea
          id="collaboration-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={2000}
          rows={3}
          autoFocus
          placeholder="Both organizations will see this."
        />
        <p className="text-[11px] text-muted-foreground">The task and everything on it are kept as a record.</p>
      </div>
      <DialogFooter>
        <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={submitting}>
          Cancel
        </Button>
        <Button variant="destructive" size="sm" onClick={submit} disabled={submitting || (required && !trimmed)}>
          {submitting ? "Saving..." : confirmLabel}
        </Button>
      </DialogFooter>
    </>
  );
}
