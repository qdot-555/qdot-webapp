"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AsyncBoundary } from "@/components/loading";
import { ChevronDown, ChevronRight, History, MessageSquare } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { richTextToPlain } from "@/lib/richtext/serialize";
import type { TaskCommentItem } from "@/lib/comments/server";
import type { DelegationEntry, DescriptionHistoryEntry } from "./board-types";
import { DelegationHistoryRow } from "./DelegationHistoryRows";
import { DescriptionHistoryRow } from "./DescriptionHistoryRows";

function ActivityListSkeleton() {
  return (
    <div className="space-y-2 py-2" aria-hidden>
      {[1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  );
}

type MergedItem =
  | { kind: "delegation"; id: string; createdAt: string; entry: DelegationEntry }
  | { kind: "description"; id: string; createdAt: string; entry: DescriptionHistoryEntry }
  | { kind: "comment"; id: string; createdAt: string; comment: TaskCommentItem };

function mergeAndSort(
  delegation: DelegationEntry[],
  description: DescriptionHistoryEntry[],
  comments: TaskCommentItem[]
): MergedItem[] {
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
    ...comments.map((comment) => ({
      kind: "comment" as const,
      id: comment.id,
      createdAt: comment.createdAt,
      comment,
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

const COMMENT_PREVIEW_LEN = 120;

function CommentActivityRow({
  comment,
  isLast,
}: {
  readonly comment: TaskCommentItem;
  readonly isLast: boolean;
}) {
  const plain = richTextToPlain(comment.body);
  const preview =
    plain.length > COMMENT_PREVIEW_LEN
      ? `${plain.slice(0, COMMENT_PREVIEW_LEN - 3)}…`
      : plain;

  return (
    <div
      className={`relative flex gap-2 pb-4 pl-6 ${isLast ? "" : "border-l border-border/60 ml-2"}`}
    >
      <span className="absolute left-0 top-1 flex h-4 w-4 -translate-x-1/2 items-center justify-center rounded-full border bg-background text-muted-foreground">
        <MessageSquare className="h-2.5 w-2.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">
            {comment.authorDisplayName ?? "Someone"}
          </span>{" "}
          commented
          {comment.updatedAt ? " (edited later)" : ""}
        </p>
        <p className="whitespace-pre-wrap text-sm text-foreground/90">{preview || "—"}</p>
      </div>
    </div>
  );
}

type ActivityTab = "all" | "delegation" | "description" | "comments";

export function TaskActivityTimeline({
  taskId,
  refreshKey = 0,
}: {
  readonly taskId: string;
  /** Bump after save so an already-expanded timeline refetches. */
  readonly refreshKey?: number | string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [activityTab, setActivityTab] = useState<ActivityTab>("all");
  const [delegation, setDelegation] = useState<DelegationEntry[]>([]);
  const [description, setDescription] = useState<DescriptionHistoryEntry[]>([]);
  const [comments, setComments] = useState<TaskCommentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const prevTaskIdRef = useRef(taskId);
  const prevRefreshKeyRef = useRef(refreshKey);

  const merged = useMemo(
    () => mergeAndSort(delegation, description, comments),
    [delegation, description, comments]
  );
  const delegationSorted = useMemo(() => sortByCreatedAtDesc(delegation), [delegation]);
  const descriptionSorted = useMemo(() => sortByCreatedAtDesc(description), [description]);
  const commentsSorted = useMemo(() => sortByCreatedAtDesc(comments), [comments]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [delRes, descRes, commentRes] = await Promise.all([
        apiClient.get<{ ok: boolean; history?: DelegationEntry[] }>(
          API.TASK_DELEGATION_HISTORY(taskId)
        ),
        apiClient.get<{ ok: boolean; history?: DescriptionHistoryEntry[] }>(
          API.TASK_DESCRIPTION_HISTORY(taskId)
        ),
        fetch(API.TASK_COMMENTS(taskId)).then((r) => r.json() as Promise<{
          ok?: boolean;
          comments?: TaskCommentItem[];
        }>),
      ]);
      setDelegation(delRes?.history ?? []);
      setDescription(descRes?.history ?? []);
      setComments(commentRes?.ok ? (commentRes.comments ?? []) : []);
    } catch {
      setDelegation([]);
      setDescription([]);
      setComments([]);
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    if (prevTaskIdRef.current !== taskId) {
      prevTaskIdRef.current = taskId;
      setDelegation([]);
      setDescription([]);
      setComments([]);
      setExpanded(false);
      setActivityTab("all");
      prevRefreshKeyRef.current = refreshKey;
    }
  }, [taskId, refreshKey]);

  useEffect(() => {
    if (prevRefreshKeyRef.current === refreshKey) return;
    prevRefreshKeyRef.current = refreshKey;
    if (expanded) void fetchAll();
  }, [refreshKey, expanded, fetchAll]);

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
            Delegation, description, and comments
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
          <AsyncBoundary
            isLoading={loading}
            skeleton={<ActivityListSkeleton />}
            isEmpty={!loading && merged.length === 0}
            empty={
              <p className="py-3 text-center text-xs text-muted-foreground">No activity yet.</p>
            }
          >
            <Tabs
              value={activityTab}
              onValueChange={(v) => setActivityTab(v as ActivityTab)}
              className="w-full gap-3"
            >
              <TabsList className="grid h-auto w-full grid-cols-2 gap-0.5 p-1 sm:grid-cols-4">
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
                <TabsTrigger value="comments" className="gap-1 px-2 text-xs sm:text-sm">
                  <span className="truncate">Comments</span>
                  {comments.length > 0 ? (
                    <Badge variant="secondary" className="h-4 min-w-[1.125rem] px-1 text-[10px]">
                      {comments.length}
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
                    if (item.kind === "comment") {
                      return (
                        <CommentActivityRow
                          key={`c-${item.id}`}
                          comment={item.comment}
                          isLast={isLast}
                        />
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
              <TabsContent value="comments" className="mt-0">
                {commentsSorted.length === 0 ? (
                  <p className="py-3 text-center text-xs text-muted-foreground">No comments yet.</p>
                ) : (
                  <div className="relative space-y-0 pt-1">
                    {commentsSorted.map((comment, idx) => (
                      <CommentActivityRow
                        key={comment.id}
                        comment={comment}
                        isLast={idx === commentsSorted.length - 1}
                      />
                    ))}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </AsyncBoundary>
        </div>
      )}
    </div>
  );
}
