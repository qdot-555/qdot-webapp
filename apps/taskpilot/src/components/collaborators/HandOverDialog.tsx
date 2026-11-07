"use client";

import { useEffect, useState } from "react";
import { ArrowRightLeft, FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

type Source = {
  delegationId: string;
  partnerOrgName: string | null;
  files: Array<{ id: string; fileName: string; sizeBytes: number }>;
};

interface HandOverDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskId: string;
  /** The collaboration receiving the hand-over. */
  to: { delegationId: string; partnerName: string } | null;
  onDone: () => void;
}

/** Plain text as HTML (the server sanitizes too). */
const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const formatSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/**
 * Hand over (design §5.5): pick another collaboration on this task, the files from it to pass
 * on, and a note. The receiving partner gets them as a message in its collaboration; nothing
 * else of the other collaboration is shared.
 */
export function HandOverDialog(props: HandOverDialogProps) {
  const [submitting, setSubmitting] = useState(false);
  return (
    <Dialog open={props.open} onOpenChange={(next) => !submitting && props.onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        {props.open && props.to && <HandOverForm {...props} to={props.to} submitting={submitting} setSubmitting={setSubmitting} />}
      </DialogContent>
    </Dialog>
  );
}

function HandOverForm({
  onOpenChange,
  taskId,
  to,
  onDone,
  submitting,
  setSubmitting,
}: HandOverDialogProps & {
  to: NonNullable<HandOverDialogProps["to"]>;
  submitting: boolean;
  setSubmitting: (v: boolean) => void;
}) {
  const [sources, setSources] = useState<Source[] | null>(null);
  const [fromId, setFromId] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");

  useEffect(() => {
    const request = new AbortController();
    fetch(`/api/tasks/${taskId}/collaborations/${to.delegationId}`, { credentials: "include", signal: request.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error(json.error || "Could not load the other collaborations");
        setSources(json.sources);
        if (json.sources.length > 0) setFromId(json.sources[0].delegationId);
      })
      .catch((err) => {
        if ((err as Error)?.name !== "AbortError") toast.error((err as Error).message);
      });
    return () => request.abort();
  }, [taskId, to.delegationId]);

  const source = sources?.find((s) => s.delegationId === fromId) ?? null;
  const canSubmit = Boolean(source) && (picked.size > 0 || note.trim().length > 0) && !submitting;

  const submit = async () => {
    if (!canSubmit || !source) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}/collaborations/${to.delegationId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "hand_over",
          fromDelegationId: source.delegationId,
          note: note.trim() ? `<p>${escapeHtml(note.trim())}</p>` : null,
          attachmentIds: [...picked],
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Hand-over failed");
      toast.success(`Handed over to ${to.partnerName}`);
      onOpenChange(false);
      onDone();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ArrowRightLeft className="h-5 w-5" />
          Hand over to {to.partnerName}
        </DialogTitle>
        <DialogDescription>
          Pass files and a note from another collaboration on this task. {to.partnerName} gets them as a message in
          your collaboration with them, and sees nothing else of the other collaboration.
        </DialogDescription>
      </DialogHeader>

      {sources === null ? (
        <p className="py-4 text-sm text-muted-foreground">Loading…</p>
      ) : sources.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">This task has no other collaborations to hand over from.</p>
      ) : (
        <div className="max-h-[55vh] space-y-4 overflow-y-auto py-1">
          <div className="space-y-1.5">
            <label htmlFor="handover-from" className="text-xs font-medium">
              From
            </label>
            <select
              id="handover-from"
              value={fromId}
              onChange={(e) => {
                setFromId(e.target.value);
                setPicked(new Set());
              }}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              {sources.map((s) => (
                <option key={s.delegationId} value={s.delegationId}>
                  {s.partnerOrgName ?? "Partner"}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="space-y-1.5">
            <legend className="text-xs font-medium">Files</legend>
            {source && source.files.length === 0 ? (
              <p className="text-xs text-muted-foreground">No files in that collaboration&apos;s conversation yet.</p>
            ) : (
              <ul className="space-y-1">
                {source?.files.map((f) => (
                  <li key={f.id}>
                    <label className="flex items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted/40">
                      <Checkbox
                        checked={picked.has(f.id)}
                        onCheckedChange={(v) =>
                          setPicked((prev) => {
                            const next = new Set(prev);
                            if (v === true) next.add(f.id);
                            else next.delete(f.id);
                            return next;
                          })
                        }
                        aria-label={`Hand over ${f.fileName}`}
                      />
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{f.fileName}</span>
                      <span className="text-[11px] text-muted-foreground">{formatSize(f.sizeBytes)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>

          <div className="space-y-1.5">
            <label htmlFor="handover-note" className="text-xs font-medium">
              Note
            </label>
            <Textarea
              id="handover-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={4000}
              rows={3}
              placeholder="e.g. Materials delivered on 12 Nov; delivery note attached. You can start."
            />
          </div>
        </div>
      )}

      <DialogFooter>
        <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={submitting}>
          Cancel
        </Button>
        <Button size="sm" onClick={submit} disabled={!canSubmit}>
          {submitting ? "Handing over..." : "Hand over"}
        </Button>
      </DialogFooter>
    </>
  );
}
