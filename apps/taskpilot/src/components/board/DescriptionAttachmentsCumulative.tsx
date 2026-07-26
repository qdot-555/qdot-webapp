"use client";

import { useEffect, useState } from "react";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import type { DescriptionHistoryEntry } from "./board-types";
import { AttachmentLink } from "./AttachmentLink";

type CumulativeItem = {
  id: string;
  fileName: string;
  downloadUrl: string;
  storageProvider?: string;
  externalUrl?: string | null;
};

export function DescriptionAttachmentsCumulative({
  taskId,
  refreshKey = 0,
}: {
  readonly taskId: string;
  /** Bump after save so the list refetches without changing taskId. */
  readonly refreshKey?: number | string;
}) {
  const [items, setItems] = useState<CumulativeItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const data = await apiClient.get<{ ok: boolean; history?: DescriptionHistoryEntry[] }>(
          API.TASK_DESCRIPTION_HISTORY(taskId)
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
    };
  }, [taskId, refreshKey]);

  if (loading || items.length === 0) return null;

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">Files on this task</p>
      <ul className="flex flex-wrap gap-2">
        {items.map((a) => (
          <li key={a.id} className="rounded-md border bg-muted/40 px-2 py-1">
            <AttachmentLink
              fileName={a.fileName}
              downloadUrl={a.downloadUrl}
              storageProvider={a.storageProvider}
              externalUrl={a.externalUrl}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
