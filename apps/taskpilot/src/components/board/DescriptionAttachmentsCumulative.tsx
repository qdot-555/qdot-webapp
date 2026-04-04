"use client";

import { useEffect, useState } from "react";
import { Paperclip } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import type { DescriptionHistoryEntry } from "./board-types";

type CumulativeItem = { id: string; fileName: string; downloadUrl: string };

export function DescriptionAttachmentsCumulative({ taskId }: { readonly taskId: string }) {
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
              flat.push({ id: a.id, fileName: a.fileName, downloadUrl: a.downloadUrl });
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
  }, [taskId]);

  if (loading || items.length === 0) return null;

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">Files on this task</p>
      <ul className="flex flex-wrap gap-2">
        {items.map((a) => (
          <li key={a.id}>
            <a
              href={a.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-center gap-1 rounded-md border bg-muted/40 px-2 py-1 text-xs text-primary hover:bg-muted"
            >
              <Paperclip className="h-3 w-3 shrink-0" />
              <span className="truncate">{a.fileName}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
