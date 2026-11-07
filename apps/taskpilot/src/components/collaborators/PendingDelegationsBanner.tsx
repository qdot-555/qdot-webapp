"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Building2, Check, X, ArrowRight, Handshake, Hourglass } from "lucide-react";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { ReasonDialog } from "./ReasonDialog";

export interface PendingDelegationItem {
  id: string;
  taskId: string;
  taskTitle: string;
  taskPriority?: string | null;
  boardId: string;
  delegatedByOrgId: string;
  delegatedByOrgName: string;
  delegatedToOrgId: string;
  status: string;
  notes?: string | null;
  isCollaboration?: boolean;
  waitingNote?: string | null;
  createdAt: string | null;
}

interface PendingDelegationsBannerProps {
  orgId?: string | null;
}

/**
 * Dashboard banner listing pending incoming task delegations for the active organization.
 */
export function PendingDelegationsBanner({ orgId }: PendingDelegationsBannerProps) {
  const router = useRouter();
  const [delegations, setDelegations] = useState<PendingDelegationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [declining, setDeclining] = useState<PendingDelegationItem | null>(null);

  const fetchDelegations = async () => {
    if (!orgId) return;
    try {
      setLoading(true);
      const res = await fetch(`/api/organizations/${orgId}/delegations/incoming`, {
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setDelegations(data.delegations || []);
      }
    } catch (err) {
      console.error("[PendingDelegationsBanner] Fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  // Another organization's list is never shown under this one's name: cleared
  // while rendering, then fetched again.
  const [listedFor, setListedFor] = useState(orgId);
  if (listedFor !== orgId) {
    setListedFor(orgId);
    setDelegations([]);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches from the API; the loading flag guards the buttons while it runs
    if (orgId) void fetchDelegations();
  }, [orgId]);

  if (!orgId || delegations.length === 0) {
    return null;
  }

  const handleAccept = async (item: PendingDelegationItem) => {
    try {
      setActingId(item.id);
      const res = await fetch(`/api/tasks/${item.taskId}/delegations/${item.id}/accept`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to accept delegation");
      }
      toast.success(
        item.isCollaboration
          ? `You're now working with ${item.delegatedByOrgName} on this task`
          : `Task delegation from "${item.delegatedByOrgName}" accepted`
      );
      setDelegations((prev) => prev.filter((d) => d.id !== item.id));
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to accept delegation");
    } finally {
      setActingId(null);
    }
  };

  const handleDecline = async (item: PendingDelegationItem, reason?: string) => {
    try {
      setActingId(item.id);
      const res = await fetch(`/api/tasks/${item.taskId}/delegations/${item.id}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ reason: reason ?? null }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to decline delegation");
      }
      toast.success(item.isCollaboration ? "Collaboration declined" : "Task delegation declined");
      setDeclining(null);
      setDelegations((prev) => prev.filter((d) => d.id !== item.id));
      router.refresh();
    } catch (err: any) {
      toast.error(err.message || "Failed to decline delegation");
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="mb-6 space-y-3">
      {delegations.map((item) => {
        const isBusy = actingId === item.id;
        return (
          <div
            key={item.id}
            role="status"
            className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.07] p-4 shadow-sm transition-all sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/25">
                {item.isCollaboration ? <Handshake className="h-5 w-5" /> : <Building2 className="h-5 w-5" />}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    {item.isCollaboration ? "Collaboration invitation" : "Incoming Task Delegation"}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[10px] font-normal border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  >
                    Pending
                  </Badge>
                  {item.taskPriority && (
                    <Badge variant="secondary" className="capitalize text-[10px]">
                      {item.taskPriority}
                    </Badge>
                  )}
                </div>

                <p className="text-sm font-semibold text-foreground mt-0.5 truncate">
                  {item.taskTitle}
                </p>

                <p className="text-xs text-muted-foreground mt-0.5">
                  {item.isCollaboration ? "Invited by " : "Delegated by: "}
                  <strong className="text-foreground">{item.delegatedByOrgName}</strong>
                  {item.notes ? ` · "${item.notes}"` : ""}
                </p>
                {item.waitingNote && (
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
                    <Hourglass className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                    <span>
                      Waiting on: <span className="text-foreground">{item.waitingNote}</span>
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center pt-1 sm:pt-0">
              <Button
                size="sm"
                className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={isBusy}
                onClick={() => handleAccept(item)}
              >
                {isBusy ? (
                  <LoadingSpinner size="sm" className="mr-1.5" />
                ) : (
                  <Check className="h-3.5 w-3.5 mr-1.5" />
                )}
                Accept
              </Button>

              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs text-destructive hover:bg-destructive/10"
                disabled={isBusy}
                onClick={() => (item.isCollaboration ? setDeclining(item) : handleDecline(item))}
              >
                <X className="h-3.5 w-3.5 mr-1.5" />
                Decline
              </Button>
            </div>
          </div>
        );
      })}
      <ReasonDialog
        open={declining !== null}
        onOpenChange={(open) => !open && setDeclining(null)}
        title="Decline collaboration"
        description={
          <>
            Say why you are declining <strong>{declining?.taskTitle}</strong>.{" "}
            {declining?.delegatedByOrgName ?? "The organization that invited you"} will see it.
          </>
        }
        confirmLabel="Decline"
        onConfirm={async (reason) => {
          if (declining) await handleDecline(declining, reason);
        }}
      />
    </div>
  );
}
export default PendingDelegationsBanner;
