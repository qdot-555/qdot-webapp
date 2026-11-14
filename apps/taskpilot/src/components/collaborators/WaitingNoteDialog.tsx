"use client";

import { useState } from "react";
import { toast } from "sonner";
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

/** Tells the chip row and the split view that a collaboration changed, so both reload. */
export const COLLABORATIONS_CHANGED_EVENT = "taskpilot:collaborations-changed";
export function announceCollaborationsChanged() {
  window.dispatchEvent(new Event(COLLABORATIONS_CHANGED_EVENT));
}

interface WaitingNoteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The task the collaboration was started from. */
  taskId: string;
  delegationId: string;
  partnerName: string;
  currentNote: string | null;
  onSaved: () => void;
}

/** The note the partner sees on its task while it waits (clear it when they can go ahead). */
export function WaitingNoteDialog(props: WaitingNoteDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-md">{props.open && <WaitingNoteForm {...props} />}</DialogContent>
    </Dialog>
  );
}

function WaitingNoteForm({ onOpenChange, taskId, delegationId, partnerName, currentNote, onSaved }: WaitingNoteDialogProps) {
  const [note, setNote] = useState(currentNote ?? "");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}/collaborations/${delegationId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "waiting_note", note: note.trim() || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Could not save the note");
      toast.success(note.trim() ? "Waiting note saved" : "Waiting note cleared: the partner can go ahead");
      onOpenChange(false);
      onSaved();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Waiting on</DialogTitle>
        <DialogDescription>{partnerName} sees this on their task. Clear it when they can go ahead.</DialogDescription>
      </DialogHeader>
      <Textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={2000}
        rows={3}
        autoFocus
        aria-label="Waiting note"
        placeholder="e.g. Materials arrive on the 20th"
      />
      <DialogFooter>
        <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={saving}>
          Cancel
        </Button>
        <Button size="sm" onClick={save} disabled={saving}>
          {saving ? "Saving..." : note.trim() ? "Save" : "Clear note"}
        </Button>
      </DialogFooter>
    </>
  );
}
