"use client";

import { useEffect, useRef, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { API } from "@/lib/api-paths";
import { toast } from "sonner";
import { Paperclip, X } from "lucide-react";
import { StorageUploadHint } from "@/components/board/StorageUploadHint";

export type DelegationUploadedFile = {
  stagingToken?: string;
  storagePath?: string | null;
  fileName: string;
  sizeBytes: number;
  contentType: string | null;
  provider?: string;
  fellBackToPlatform?: boolean;
};

type DelegateTaskConfirmDialogProps = {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly taskId: string;
  /** Names of people being added (shown in title/description). */
  readonly addedDisplayNames?: string[];
  readonly onConfirm: (payload: {
    reason: string;
    attachments: DelegationUploadedFile[];
  }) => Promise<void> | void;
};

export function DelegateTaskConfirmDialog({
  open,
  onOpenChange,
  taskId,
  addedDisplayNames,
  onConfirm,
}: DelegateTaskConfirmDialogProps) {
  const [reason, setReason] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [reasonError, setReasonError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const addedLabel =
    addedDisplayNames && addedDisplayNames.length > 0
      ? addedDisplayNames.join(", ")
      : null;

  useEffect(() => {
    if (open) {
      setReason("");
      setFiles([]);
      setReasonError(false);
    }
  }, [open, taskId]);

  function removeFile(i: number) {
    setFiles((prev) => prev.filter((_, idx) => idx !== i));
  }

  async function handleConfirm() {
    if (!reason.trim()) {
      setReasonError(true);
      return;
    }
    setReasonError(false);
    setBusy(true);
    try {
      const attachments: DelegationUploadedFile[] = [];
      for (const f of files) {
        const fd = new FormData();
        fd.append("file", f);
        const res = await fetch(API.TASK_DELEGATION_UPLOAD(taskId), {
          method: "POST",
          body: fd,
          credentials: "include",
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          file?: {
            stagingToken?: string;
            storagePath?: string | null;
            fileName: string;
            sizeBytes: number;
            contentType?: string | null;
            provider?: string;
            fellBackToPlatform?: boolean;
          };
        };
        if (!res.ok || !data.ok || !data.file) {
          throw new Error(data.error || "Upload failed");
        }
        if (data.file.fellBackToPlatform) {
          toast.message("Couldn't save to Google Drive — saved to TaskPilot Storage instead");
        }
        attachments.push({
          stagingToken: data.file.stagingToken,
          storagePath: data.file.storagePath,
          fileName: data.file.fileName,
          sizeBytes: data.file.sizeBytes,
          contentType: data.file.contentType ?? null,
          provider: data.file.provider,
          fellBackToPlatform: data.file.fellBackToPlatform,
        });
      }
      await onConfirm({ reason: reason.trim(), attachments });
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delegation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {addedLabel ? `Add assignee${addedDisplayNames!.length > 1 ? "s" : ""}: ${addedLabel}` : "Update assignees"}
          </DialogTitle>
          <DialogDescription>
            {addedLabel
              ? `Add a reason for assigning this task to ${addedLabel}. You can attach supporting files.`
              : "Add a reason for the assignee change. You can attach supporting files."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="delegation-reason">Reason</Label>
            <Textarea
              id="delegation-reason"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (reasonError && e.target.value.trim()) setReasonError(false);
              }}
              placeholder="Why are you delegating this task?"
              rows={3}
              className={reasonError ? "border-destructive" : undefined}
            />
            {reasonError && <p className="text-xs text-destructive">Reason is required.</p>}
          </div>
          <div className="space-y-1.5">
            <Label>Attachments</Label>
            <StorageUploadHint />
            <input
              ref={inputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                const list = e.target.files;
                if (list?.length) {
                  setFiles((prev) => [...prev, ...Array.from(list)]);
                }
                e.target.value = "";
              }}
            />
            <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
              <Paperclip className="h-4 w-4 mr-2" />
              Add files
            </Button>
            {files.length > 0 && (
              <ul className="text-sm space-y-1 border rounded-md p-2 max-h-32 overflow-y-auto">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2">
                    <span className="truncate">{f.name}</span>
                    <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => removeFile(i)}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Back
          </Button>
          <Button type="button" onClick={() => void handleConfirm()} loading={busy} loadingText="Saving...">
            Confirm & save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
