"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChevronDown, ChevronRight, History } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import type { DelegationEntry, DescriptionHistoryEntry } from "./board-types";
import { DelegationHistoryRow } from "./DelegationHistoryRows";
import { DescriptionHistoryRow } from "./DescriptionHistoryRows";

type MergedItem =
  | { kind: "delegation"; id: string; createdAt: string; entry: DelegationEntry }
  | { kind: "description"; id: string; createdAt: string; entry: DescriptionHistoryEntry };

function mergeAndSort(delegation: DelegationEntry[], description: DescriptionHistoryEntry[]): MergedItem[] {
  const items: MergedItem[] = [
    ...delegation.map((entry) => ({
      kind: "delegation" as const,
      id: entry.id,
      createdAt: entry.createdAt,
      entry,
    })),
    ...description.map((entry) => ({
      kind: "description" as const,
      id: entry.id,
      createdAt: entry.createdAt,
      entry,
    })),
  ];
  items.sort((a, b) => {
    const ta = new Date(a.createdAt).getTime();
    const tb = new Date(b.createdAt).getTime();
    if (tb !== ta) return tb - ta;
    return a.id.localeCompare(b.id);
  });
  return items;
}

function sortByCreatedAtDesc<T extends { createdAt: string }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function TaskActivityTimeline({ taskId }: { readonly taskId: string }) {
  const [expanded, setExpanded] = useState(false);
  const [activityTab, setActivityTab] = useState<"all" | "delegation" | "description">("all");
  const [delegation, setDelegation] = useState<DelegationEntry[]>([]);
  const [description, setDescription] = useState<DescriptionHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const prevTaskIdRef = useRef(taskId);

  const merged = useMemo(() => mergeAndSort(delegation, description), [delegation, description]);
  const delegationSorted = useMemo(() => sortByCreatedAtDesc(delegation), [delegation]);
  const descriptionSorted = useMemo(() => sortByCreatedAtDesc(description), [description]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [delRes, descRes] = await Promise.all([
        apiClient.get<{ ok: boolean; history?: DelegationEntry[] }>(
          API.TASK_DELEGATION_HISTORY(taskId)
        ),
        apiClient.get<{ ok: boolean; history?: DescriptionHistoryEntry[] }>(
          API.TASK_DESCRIPTION_HISTORY(taskId)
        ),
      ]);
      setDelegation(delRes?.history ?? []);
      setDescription(descRes?.history ?? []);
    } catch {
      setDelegation([]);
      setDescription([]);
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    if (prevTaskIdRef.current !== taskId) {
      prevTaskIdRef.current = taskId;
      setDelegation([]);
      setDescription([]);
      setExpanded(false);
      setActivityTab("all");
    }
  }, [taskId]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next) void fetchAll();
  };

  return (
    <div className="rounded-lg border">
      <button
        type="button"
        onClick={handleToggle}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        {expanded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
        <History className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-foreground">Activity</span>
          <span className="block text-xs font-normal text-muted-foreground">
            Switch tabs to focus delegation or description
          </span>
        </span>
        {merged.length > 0 && (
          <Badge variant="secondary" className="h-4 shrink-0 px-1.5 text-[10px]">
            {merged.length}
          </Badge>
        )}
      </button>
      {expanded && (
        <div className="border-t px-3 py-2">
          {loading ? (
            <div className="flex items-center justify-center py-4">
              <LoadingSpinner size="sm" />
              <span className="ml-2 text-xs text-muted-foreground">Loading activity…</span>
            </div>
          ) : merged.length === 0 ? (
            <p className="py-3 text-center text-xs text-muted-foreground">No activity yet.</p>
          ) : (
            <Tabs
              value={activityTab}
              onValueChange={(v) => setActivityTab(v as "all" | "delegation" | "description")}
              className="w-full gap-3"
            >
              <TabsList className="grid h-auto w-full grid-cols-3 gap-0.5 p-1 sm:w-full">
                <TabsTrigger value="all" className="gap-1 px-2 text-xs sm:text-sm">
                  <span className="truncate">All</span>
                  {merged.length > 0 ? (
                    <Badge variant="secondary" className="h-4 min-w-[1.125rem] px-1 text-[10px]">
                      {merged.length}
                    </Badge>
                  ) : null}
                </TabsTrigger>
                <TabsTrigger value="delegation" className="gap-1 px-2 text-xs sm:text-sm">
                  <span className="truncate">Delegation</span>
                  {delegation.length > 0 ? (
                    <Badge variant="secondary" className="h-4 min-w-[1.125rem] px-1 text-[10px]">
                      {delegation.length}
                    </Badge>
                  ) : null}
                </TabsTrigger>
                <TabsTrigger value="description" className="gap-1 px-2 text-xs sm:text-sm">
                  <span className="truncate">Description</span>
                  {description.length > 0 ? (
                    <Badge variant="secondary" className="h-4 min-w-[1.125rem] px-1 text-[10px]">
                      {description.length}
                    </Badge>
                  ) : null}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="all" className="mt-0">
                <div className="relative space-y-0 pt-1">
                  {merged.map((item, idx) => {
                    const isLast = idx === merged.length - 1;
                    if (item.kind === "delegation") {
                      return (
                        <DelegationHistoryRow key={`d-${item.id}`} entry={item.entry} isLast={isLast} />
                      );
                    }
                    return (
                      <DescriptionHistoryRow key={`desc-${item.id}`} entry={item.entry} isLast={isLast} />
                    );
                  })}
                </div>
              </TabsContent>
              <TabsContent value="delegation" className="mt-0">
                {delegationSorted.length === 0 ? (
                  <p className="py-3 text-center text-xs text-muted-foreground">
                    No delegation activity yet.
                  </p>
                ) : (
                  <div className="relative space-y-0 pt-1">
                    {delegationSorted.map((entry, idx) => (
                      <DelegationHistoryRow
                        key={entry.id}
                        entry={entry}
                        isLast={idx === delegationSorted.length - 1}
                      />
                    ))}
                  </div>
                )}
              </TabsContent>
              <TabsContent value="description" className="mt-0">
                {descriptionSorted.length === 0 ? (
                  <p className="py-3 text-center text-xs text-muted-foreground">
                    No description changes yet.
                  </p>
                ) : (
                  <div className="relative space-y-0 pt-1">
                    {descriptionSorted.map((entry, idx) => (
                      <DescriptionHistoryRow
                        key={entry.id}
                        entry={entry}
                        isLast={idx === descriptionSorted.length - 1}
                      />
                    ))}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          )}
        </div>
      )}
    </div>
  );
}
