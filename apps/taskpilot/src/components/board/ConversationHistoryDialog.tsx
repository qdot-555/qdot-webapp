"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { API } from "@/lib/api-paths";
import { RichTextContent } from "@/components/richtext/RichTextContent";

export type ConversationHistoryEntry = {
  id: string;
  taskId: string;
  messageId: string | null;
  editedByUserId: string;
  action: string;
  previousBody: string | null;
  nextBody: string | null;
  createdAt: string;
  editorDisplayName: string | null;
  editorAvatarUrl: string | null;
};

function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

function actionLabel(action: string): string {
  if (action === "created") return "Posted";
  if (action === "edited") return "Edited";
  if (action === "deleted") return "Deleted";
  return action;
}

export function ConversationHistoryDialog({
  open,
  onOpenChange,
  taskId,
  messageId,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly taskId: string;
  readonly messageId: string;
}) {
  const [history, setHistory] = useState<ConversationHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Enter the loading state during render when the dialog opens (or the message changes while open).
  const [loadedFor, setLoadedFor] = useState({ open: false, taskId, messageId });
  if (loadedFor.open !== open || loadedFor.taskId !== taskId || loadedFor.messageId !== messageId) {
    setLoadedFor({ open, taskId, messageId });
    if (open) {
      setLoading(true);
      setError(null);
    }
  }

  useEffect(() => {
    if (!open) return;
    void (async () => {
      try {
        const res = await fetch(API.TASK_CONVERSATION_MESSAGE_HISTORY(taskId, messageId));
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setError(data.error ?? "Failed to load history");
          setHistory([]);
          return;
        }
        setHistory(data.history ?? []);
      } catch {
        setError("Failed to load history");
        setHistory([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [open, taskId, messageId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(80vh,32rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Message history</DialogTitle>
          <DialogDescription>Revisions and actions for this message.</DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner size="md" />
          </div>
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-muted-foreground">No history recorded yet.</p>
        ) : (
          <ul className="space-y-4">
            {history.map((h) => (
              <li key={h.id} className="space-y-1 border-b border-border/60 pb-3 last:border-0">
                <p className="text-xs text-muted-foreground">
                  {actionLabel(h.action)} · {h.editorDisplayName ?? "Unknown"} ·{" "}
                  {formatWhen(h.createdAt)}
                </p>
                {h.previousBody ? (
                  <RichTextContent
                    value={h.previousBody}
                    className="rounded bg-muted/50 px-2 py-1 text-xs text-muted-foreground line-through"
                  />
                ) : null}
                {h.nextBody ? (
                  <RichTextContent value={h.nextBody} className="text-sm" />
                ) : h.action === "deleted" && h.previousBody ? (
                  <p className="text-xs italic text-muted-foreground">Message removed</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
