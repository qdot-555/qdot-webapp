"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Handshake, Hourglass, Lock, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import type { PendingCollaborationInvitation } from "@/lib/tasks/collaboration-invitation";
import { delegatedBoardTaskHref } from "@/lib/tasks/collaboration-links";
import { ReasonDialog } from "./ReasonDialog";

/**
 * Shown instead of a collaboration task (or its board) while the invitation is still pending:
 * the invited organization sees what it is asked to work on, but opens it only after accepting.
 */
export function CollaborationInvitationGate({ invitation }: { invitation: PendingCollaborationInvitation }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const base = `/api/tasks/${invitation.taskId}/delegations/${invitation.delegationId}`;

  const respond = async (action: "accept" | "decline", reason?: string) => {
    setBusy(true);
    try {
      const res = await fetch(`${base}/${action}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "decline" ? { reason } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || `Could not ${action} the invitation`);
      if (action === "accept") {
        toast.success(`Collaboration with ${invitation.fromOrgName} accepted`);
        router.replace(delegatedBoardTaskHref(invitation.boardId, invitation.taskId));
        router.refresh();
      } else {
        toast.success("Collaboration declined");
        setDeclining(false);
        router.replace("/dashboard");
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-10" data-testid="collaboration-invitation-gate">
      <div className="w-full max-w-lg rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-6 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 ring-1 ring-amber-500/25 dark:text-amber-400">
            <Handshake className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Collaboration invitation
              </span>
              <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-[10px] font-normal text-amber-600 dark:text-amber-400">
                Pending
              </Badge>
              {invitation.taskPriority && (
                <Badge variant="secondary" className="text-[10px] capitalize">
                  {invitation.taskPriority}
                </Badge>
              )}
            </div>
            <h1 className="mt-1 text-base font-semibold text-foreground">{invitation.taskTitle}</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              From <strong className="text-foreground">{invitation.fromOrgName}</strong>
            </p>
            {invitation.waitingNote && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                <Hourglass className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                <span>
                  Waiting on: <span className="text-foreground">{invitation.waitingNote}</span>
                </span>
              </p>
            )}
          </div>
        </div>

        <p className="mt-5 flex items-start gap-2 rounded-lg bg-background/60 p-3 text-sm text-muted-foreground">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {invitation.canRespond ? (
            <span>Accept the invitation to open this task. Until then its details, files and conversation stay closed.</span>
          ) : (
            <span>
              This task opens once an owner or admin of your organization accepts the invitation. Until then its details,
              files and conversation stay closed.
            </span>
          )}
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard">Back to dashboard</Link>
          </Button>
          {invitation.canRespond && (
            <>
              <Button
                size="sm"
                variant="outline"
                className="text-destructive hover:bg-destructive/10"
                disabled={busy}
                onClick={() => setDeclining(true)}
              >
                <X className="mr-1.5 h-3.5 w-3.5" />
                Decline
              </Button>
              <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy} onClick={() => respond("accept")}>
                {busy ? <LoadingSpinner size="sm" className="mr-1.5" /> : <Check className="mr-1.5 h-3.5 w-3.5" />}
                Accept and open
              </Button>
            </>
          )}
        </div>
      </div>
      <ReasonDialog
        open={declining}
        onOpenChange={setDeclining}
        title="Decline collaboration"
        description={
          <>
            Say why you are declining <strong>{invitation.taskTitle}</strong>. {invitation.fromOrgName} will see it.
          </>
        }
        confirmLabel="Decline"
        onConfirm={(reason) => respond("decline", reason)}
      />
    </div>
  );
}
