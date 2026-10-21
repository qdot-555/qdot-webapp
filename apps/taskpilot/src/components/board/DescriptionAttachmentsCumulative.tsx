"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { cn } from "@/lib/utils";
import type { PreviewMode } from "@/lib/files/preview";
import { FilePreviewDialog } from "@/components/files/FilePreviewDialog";
import type { DescriptionHistoryEntry } from "./board-types";
import { AttachmentLink } from "./AttachmentLink";

type CumulativeItem = {
  id: string;
  fileName: string;
  downloadUrl: string;
  contentType?: string | null;
  sizeBytes?: number;
  storageProvider?: string;
  externalUrl?: string | null;
};

type PreviewTarget = {
  id: string;
  fileName: string;
  downloadUrl: string;
  previewUrl: string;
  previewMode: Exclude<PreviewMode, "none">;
  storageProvider?: string;
  externalUrl?: string | null;
};

export function DescriptionAttachmentsCumulative({
  taskId,
  refreshKey = 0,
  canRemove = false,
}: {
  readonly taskId: string;
  /** Bump after save so the list refetches without changing taskId. */
  readonly refreshKey?: number | string;
  /** When true, show a remove control on each committed file. */
  readonly canRemove?: boolean;
}) {
  const [items, setItems] = useState<CumulativeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  useEffect(() => {
    let cancelled = false;
    const request = new AbortController();
    (async () => {
      setLoading(true);
      try {
        const data = await apiClient.get<{ ok: boolean; history?: DescriptionHistoryEntry[] }>(
          API.TASK_DESCRIPTION_HISTORY(taskId),
          undefined,
          { signal: request.signal }
        );
        const history = data?.history ?? [];
        const seen = new Set<string>();
        const flat: CumulativeItem[] = [];
        for (const h of history) {
          for (const a of h.attachments ?? []) {
            if (!seen.has(a.id)) {
              seen.add(a.id);
              flat.push({
                id: a.id,
                fileName: a.fileName,
                downloadUrl: a.downloadUrl,
                contentType: a.contentType,
                sizeBytes: a.sizeBytes,
                storageProvider: a.storageProvider,
                externalUrl: a.externalUrl,
              });
            }
          }
        }
        if (!cancelled) setItems(flat);
      } catch {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      request.abort();
    };
  }, [taskId, refreshKey]);

  const handleRemove = async (item: CumulativeItem) => {
    if (!canRemove || removingId) return;
    try {
      setRemovingId(item.id);
      await apiClient.delete(
        API.TASK_DESCRIPTION_ATTACHMENT(taskId, item.id),
        "Failed to remove file"
      );
      setItems((prev) => prev.filter((a) => a.id !== item.id));
      if (preview?.id === item.id) setPreview(null);
      toast.success("File removed");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to remove file");
    } finally {
      setRemovingId(null);
    }
  };

  if (loading || items.length === 0) return null;

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">Files on this task</p>
      <ul className="flex flex-col gap-1.5">
        {items.map((a) => (
          <li
            key={a.id}
            className={cn(
              "flex max-w-full items-center gap-2 rounded-md border bg-muted/40 px-2 py-1.5",
              removingId === a.id && "opacity-60"
            )}
          >
            <div className="min-w-0 flex-1">
              <AttachmentLink
                fileName={a.fileName}
                downloadUrl={a.downloadUrl}
                contentType={a.contentType}
                storageProvider={a.storageProvider}
                externalUrl={a.externalUrl}
                onPreview={(payload) =>
                  setPreview({
                    id: a.id,
                    ...payload,
                  })
                }
              />
            </div>
            {canRemove ? (
              <button
                type="button"
                className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                disabled={removingId !== null}
                onClick={() => void handleRemove(a)}
                aria-label={`Remove ${a.fileName}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      <FilePreviewDialog
        open={!!preview}
        onOpenChange={(o) => !o && setPreview(null)}
        fileName={preview?.fileName ?? ""}
        previewMode={preview?.previewMode ?? "none"}
        previewUrl={preview?.previewUrl ?? ""}
        downloadUrl={preview?.downloadUrl}
        storageProvider={preview?.storageProvider}
        externalUrl={preview?.externalUrl}
      />
    </div>
  );
}
