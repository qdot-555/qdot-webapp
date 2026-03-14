"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ChevronDown, ChevronRight, History, UserMinus, UserPlus } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import type { DelegationEntry } from "./board-types";

function formatRelativeTime(iso: string): string {
  const now = Date.now();
  const then = new Date(iso).getTime();
  const diff = now - then;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function DelegationHistoryTimeline({ taskId }: { readonly taskId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [history, setHistory] = useState<DelegationEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const prevTaskIdRef = useRef(taskId);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<{ ok: boolean; history?: DelegationEntry[] }>(
        API.TASK_DELEGATION_HISTORY(taskId)
      );
      setHistory(data?.history ?? []);
    } catch {
      setHistory([]);
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    if (prevTaskIdRef.current !== taskId) {
      prevTaskIdRef.current = taskId;
      setHistory([]);
      setExpanded(false);
    }
  }, [taskId]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next) fetchHistory();
  };

  return (
    <div className="rounded-lg border">
      <button
        type="button"
        onClick={handleToggle}
        className="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
      >
        {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        <History className="h-4 w-4" />
        Delegation history
        {history.length > 0 && (
          <Badge variant="secondary" className="ml-auto text-[10px] px-1.5 h-4">
            {history.length}
          </Badge>
        )}
      </button>
      {expanded && (
        <div className="border-t px-3 py-2">
          {loading ? (
            <div className="flex items-center justify-center py-4">
              <LoadingSpinner size="sm" />
              <span className="ml-2 text-xs text-muted-foreground">Loading history...</span>
            </div>
          ) : history.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3 text-center">No delegation history yet.</p>
          ) : (
            <div className="relative space-y-0">
              {history.map((entry, idx) => {
                const isLast = idx === history.length - 1;
                const isInitialAssignment = !entry.fromAssigneeUserId && entry.toAssigneeUserId;
                const isUnassignment = entry.fromAssigneeUserId && !entry.toAssigneeUserId;
                const isReassignment = entry.fromAssigneeUserId && entry.toAssigneeUserId;

                return (
                  <div key={entry.id} className="relative flex gap-3 pb-3">
                    {!isLast && (
                      <div className="absolute left-[11px] top-6 bottom-0 w-px bg-border" />
                    )}
                    <div className="relative z-10 mt-1 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 border-background bg-muted">
                      {isUnassignment ? (
                        <UserMinus className="h-3 w-3 text-muted-foreground" />
                      ) : (
                        <UserPlus className="h-3 w-3 text-primary" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 pt-0.5">
                      <p className="text-sm leading-snug">
                        <span className="font-medium">{entry.byDisplayName ?? "Someone"}</span>
                        {isInitialAssignment && (
                          <>
                            {" "}
                            assigned to{" "}
                            <span className="font-medium">{entry.toDisplayName ?? "Unknown"}</span>
                          </>
                        )}
                        {isReassignment && (
                          <>
                            {" "}
                            reassigned from{" "}
                            <span className="font-medium">{entry.fromDisplayName ?? "Unknown"}</span> to{" "}
                            <span className="font-medium">{entry.toDisplayName ?? "Unknown"}</span>
                          </>
                        )}
                        {isUnassignment && (
                          <>
                            {" "}
                            unassigned{" "}
                            <span className="font-medium">{entry.fromDisplayName ?? "Unknown"}</span>
                          </>
                        )}
                      </p>
                      <p
                        className="text-xs text-muted-foreground mt-0.5"
                        title={new Date(entry.createdAt).toLocaleString()}
                      >
                        {formatRelativeTime(entry.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
