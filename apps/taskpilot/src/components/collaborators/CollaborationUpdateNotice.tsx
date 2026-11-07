"use client";

import { useEffect, useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { describeFields } from "@/lib/tasks/collaboration-update-fields";

type PendingUpdate = {
  id: string;
  fields: string[];
  fromOrgName: string | null;
  canDecide: boolean;
  targets: Array<{ delegationId: string; partnerName: string }>;
};

interface CollaborationUpdateNoticeProps {
  taskId: string;
  /** Reload after the task was saved (a new change may be waiting). */
  refreshKey?: string | number;
  /** Which fields to highlight on the task (empty once it is shared or dismissed). */
  onFields: (fields: string[]) => void;
  onChanged?: () => void;
}

/**
 * A change to a task's shared fields waiting to be passed on: who made it (the organization's
 * own edit, or its direct neighbour's), and which of its direct collaborators get it. The
 * changed fields are highlighted on the task until it is shared or dismissed.
 */
export function CollaborationUpdateNotice({ taskId, refreshKey, onFields, onChanged }: CollaborationUpdateNoticeProps) {
  const [update, setUpdate] = useState<PendingUpdate | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // The parent's setter, kept current without reloading on every render.
  const onFieldsRef = useRef(onFields);
  const shownIdRef = useRef<string | null>(null);
  useEffect(() => {
    onFieldsRef.current = onFields;
  });

  useEffect(() => {
    const request = new AbortController();
    fetch(`/api/tasks/${taskId}/collaboration-update`, { credentials: "include", signal: request.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        const next: PendingUpdate | null = res.ok && data.ok ? data.update ?? null : null;
        setUpdate(next);
        // A reload of the same update keeps the choices made so far; a new one starts with all.
        if (next?.id !== shownIdRef.current) setChosen(new Set(next?.targets.map((t) => t.delegationId) ?? []));
        shownIdRef.current = next?.id ?? null;
        onFieldsRef.current(next?.fields ?? []);
      })
      .catch(() => {});
    return () => request.abort();
  }, [taskId, refreshKey]);

  if (!update) return null;

  const act = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}/collaboration-update`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Something went wrong");
      toast.success(done);
      setUpdate(null);
      onFields([]);
      onChanged?.();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const what = describeFields(update.fields);
  const toggle = (id: string) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div
      className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/[0.08] px-3 py-2.5 text-sm"
      role="status"
      data-testid="collaboration-update-notice"
    >
      <p className="flex items-start gap-2 text-foreground">
        <Share2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
        <span>
          {update.fromOrgName ? (
            <>
              <strong>{update.fromOrgName}</strong> updated the {what}. The highlighted parts are new.
            </>
          ) : (
            <>You changed the {what}. Your collaborators still have the earlier version.</>
          )}
        </span>
      </p>

      {update.canDecide && update.targets.length > 0 ? (
        <div className="space-y-2 pl-6">
          <p className="text-xs text-muted-foreground">Share this update with:</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {update.targets.map((t) => (
              <label key={t.delegationId} className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={chosen.has(t.delegationId)}
                  onChange={() => toggle(t.delegationId)}
                  disabled={busy}
                  aria-label={`Share with ${t.partnerName}`}
                />
                {t.partnerName}
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              className="h-7 text-xs"
              disabled={busy || chosen.size === 0}
              onClick={() =>
                void act(
                  { action: "share", delegationIds: [...chosen] },
                  `Shared with ${update.targets.filter((t) => chosen.has(t.delegationId)).map((t) => t.partnerName).join(", ")}`
                )
              }
            >
              Share
            </Button>
            <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" disabled={busy} onClick={() => void act({ action: "dismiss" }, "Not shared")}>
              Not now
            </Button>
          </div>
        </div>
      ) : update.canDecide ? (
        <div className="pl-6">
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" disabled={busy} onClick={() => void act({ action: "dismiss" }, "Marked as seen")}>
            Got it
          </Button>
        </div>
      ) : (
        <p className="pl-6 text-xs text-muted-foreground">An owner or admin of your organization decides who gets it.</p>
      )}
    </div>
  );
}
