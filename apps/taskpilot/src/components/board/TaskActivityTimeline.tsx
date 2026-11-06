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
import type { ConversationMessageDto } from "@/lib/conversation/server";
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
  | { kind: "message"; id: string; createdAt: string; message: ConversationMessageDto };

function mergeAndSort(
  delegation: DelegationEntry[],
  description: DescriptionHistoryEntry[],
  messages: ConversationMessageDto[]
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
    ...messages.map((message) => ({
      kind: "message" as const,
      id: message.id,
      createdAt: message.createdAt,
      message,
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

function MessageActivityRow({
  message,
  isLast,
}: {
  readonly message: ConversationMessageDto;
  readonly isLast: boolean;
}) {
  const plain = message.bodyPlain || richTextToPlain(message.body);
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
            {message.author.displayName ?? "Someone"}
          </span>{" "}
          posted
          {message.edited ? " (edited later)" : ""}
        </p>
        <p className="whitespace-pre-wrap text-sm text-foreground/90">{preview || "—"}</p>
      </div>
    </div>
  );
}

type ActivityTab = "all" | "delegation" | "description" | "conversation";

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
  const [messages, setMessages] = useState<ConversationMessageDto[]>([]);
  const [loading, setLoading] = useState(false);
  const prevTaskIdRef = useRef(taskId);
  const prevRefreshKeyRef = useRef(refreshKey);

  const merged = useMemo(
    () => mergeAndSort(delegation, description, messages),
    [delegation, description, messages]
  );
  const delegationSorted = useMemo(() => sortByCreatedAtDesc(delegation), [delegation]);
  const descriptionSorted = useMemo(() => sortByCreatedAtDesc(description), [description]);
  const messagesSorted = useMemo(() => sortByCreatedAtDesc(messages), [messages]);

  // Callers enter the loading state (fetchAll only clears it): handleToggle, or during render when
  // refreshKey bumps on an expanded timeline for the same task (the refetch effect below).
  const [loadKey, setLoadKey] = useState({ taskId, refreshKey });
  if (loadKey.taskId !== taskId || loadKey.refreshKey !== refreshKey) {
    setLoadKey({ taskId, refreshKey });
    if (loadKey.taskId === taskId && expanded) setLoading(true);
  }

  const fetchAll = useCallback(async () => {
    try {
      const [delRes, descRes, convRes] = await Promise.all([
        apiClient.get<{ ok: boolean; history?: DelegationEntry[] }>(
          API.TASK_DELEGATION_HISTORY(taskId)
        ),
        apiClient.get<{ ok: boolean; history?: DescriptionHistoryEntry[] }>(
          API.TASK_DESCRIPTION_HISTORY(taskId)
        ),
        fetch(API.TASK_CONVERSATION_MESSAGES(taskId)).then((r) => r.json() as Promise<{
          ok?: boolean;
          messages?: ConversationMessageDto[];
        }>),
      ]);
      setDelegation(delRes?.history ?? []);
      setDescription(descRes?.history ?? []);
      setMessages(convRes?.ok ? (convRes.messages ?? []) : []);
    } catch {
      setDelegation([]);
      setDescription([]);
      setMessages([]);
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    if (prevTaskIdRef.current !== taskId) {
      prevTaskIdRef.current = taskId;
      setDelegation([]);
      setDescription([]);
      setMessages([]);
      setExpanded(false);
      setActivityTab("all");
      prevRefreshKeyRef.current = refreshKey;
    }
  }, [taskId, refreshKey]);

  useEffect(() => {
    if (prevRefreshKeyRef.current === refreshKey) return;
    prevRefreshKeyRef.current = refreshKey;
    if (!expanded) return;
    // fetchAll only sets state after its awaits (loading was set during render above).
    void (async () => {
      await fetchAll();
    })();
  }, [refreshKey, expanded, fetchAll]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next) {
      setLoading(true);
      void fetchAll();
    }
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
            Delegation, description, and conversation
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
                <TabsTrigger value="conversation" className="gap-1 px-2 text-xs sm:text-sm">
                  <span className="truncate">Conversation</span>
                  {messages.length > 0 ? (
                    <Badge variant="secondary" className="h-4 min-w-[1.125rem] px-1 text-[10px]">
                      {messages.length}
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
                    if (item.kind === "message") {
                      return (
                        <MessageActivityRow
                          key={`c-${item.id}`}
                          message={item.message}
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
              <TabsContent value="conversation" className="mt-0">
                {messagesSorted.length === 0 ? (
                  <p className="py-3 text-center text-xs text-muted-foreground">No messages yet.</p>
                ) : (
                  <div className="relative space-y-0 pt-1">
                    {messagesSorted.map((message, idx) => (
                      <MessageActivityRow
                        key={message.id}
                        message={message}
                        isLast={idx === messagesSorted.length - 1}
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
