"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDown, Handshake, Hourglass, Info, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { collaborationSplitHref } from "@/lib/tasks/collaboration-links";
import { CollaborateDialog, type CollaborationColumn } from "./CollaborateDialog";
import { ReasonDialog } from "./ReasonDialog";
import { HandOverDialog } from "./HandOverDialog";
import { ManageColumnsDialog } from "./ManageColumnsDialog";
import { COLLABORATIONS_CHANGED_EVENT, WaitingNoteDialog, announceCollaborationsChanged } from "./WaitingNoteDialog";

type CollaborationStatus = "on_hold" | "pending" | "active" | "declined" | "revoked";

export type CollaborationChip = {
  delegationId: string;
  subtaskId: string;
  /** The collaboration's own board (its columns). */
  boardId: string;
  status: CollaborationStatus;
  partnerOrgName: string | null;
  waitingNote: string | null;
  endedReason: string | null;
  continuesFromId: string | null;
  /** Where the partner is: the collaboration's current column. */
  columnName: string | null;
};

type Loaded = {
  canCollaborate: boolean;
  /** May act on the collaborations listed (also on a stopped task, where none start). */
  canManage?: boolean;
  /** This task's own collaboration was stopped: its collaborations go on until stopped here. */
  stoppedTask?: boolean;
  /** The organization collaborating from this task (the one an email invitation comes from). */
  actingOrgId?: string;
  collaborations: CollaborationChip[];
  candidateOrgs: Array<{ id: string; name: string }>;
  partnersWithBoard?: string[];
  defaultColumns: CollaborationColumn[];
  infoText: string;
  /** Offered when every running collaboration is done; never applied by itself. */
  doneSuggestion: { columnId: string; columnName: string } | null;
};

const STATUS_LABEL: Record<CollaborationStatus, string> = {
  on_hold: "On hold",
  pending: "Invited",
  active: "Active",
  declined: "Declined",
  revoked: "Stopped",
};

const STATUS_STYLE: Record<CollaborationStatus, string> = {
  on_hold: "border-slate-400/40 bg-slate-500/10",
  pending: "border-amber-500/30 bg-amber-500/10",
  active: "border-emerald-500/30 bg-emerald-500/10",
  declined: "border-border bg-muted/40 text-muted-foreground",
  revoked: "border-border bg-muted/40 text-muted-foreground",
};

/** What the chip says about a collaboration: the partner's column while it is active. */
function stateLabel(c: CollaborationChip): string {
  return c.status === "active" && c.columnName ? c.columnName : STATUS_LABEL[c.status];
}

/** A partner not connected yet (invited by email) stays unnamed until it accepts. */
function partnerLabel(c: CollaborationChip): string {
  return c.partnerOrgName ?? (c.status === "pending" || c.status === "on_hold" ? "Invited organization" : "Partner");
}

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || "Something went wrong");
  return data;
}

/**
 * The collaborations this organization started from a task: one 🤝 chip per partner, opening
 * that collaboration's own task, plus the Collaborate button. Each pair sees only its own.
 */
export function TaskCollaborations({
  taskId,
  readOnly = false,
  onChange,
  onCountChange,
}: {
  taskId: string;
  readOnly?: boolean;
  onChange?: () => void;
  /** How many collaborations were started from this task, once loaded (and after each change). */
  onCountChange?: (count: number) => void;
}) {
  const [data, setData] = useState<Loaded | null>(null);
  useEffect(() => {
    if (data) onCountChange?.(data.collaborations.length);
  }, [data, onCountChange]);
  // In the split view of this task, the collaboration open on the right is marked here.
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const openSubtaskId = pathname === `/tasks/${taskId}/split` ? searchParams?.get("with") ?? null : null;
  const [dialog, setDialog] = useState<{ mode: "create" } | { mode: "continue"; from: CollaborationChip } | null>(null);
  const [ending, setEnding] = useState<CollaborationChip | null>(null);
  const [noteFor, setNoteFor] = useState<CollaborationChip | null>(null);
  const [handOverTo, setHandOverTo] = useState<CollaborationChip | null>(null);
  const [columnsFor, setColumnsFor] = useState<CollaborationChip | null>(null);
  const [doneDismissed, setDoneDismissed] = useState(false);
  const [movingToDone, setMovingToDone] = useState(false);

  // Bumped after every change; the effect below reloads.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    fetch(`/api/tasks/${taskId}/collaborations`, { credentials: "include", signal: request.signal })
      .then(async (res) => {
        const json = await res.json();
        if (res.ok && json.ok && Array.isArray(json.collaborations)) setData(json);
      })
      .catch((err) => {
        if ((err as Error)?.name !== "AbortError") console.error("[TaskCollaborations] load error:", err);
      });
    return () => request.abort();
  }, [taskId, version]);

  // A change made elsewhere on the page (the split view's header) reloads the chips too.
  useEffect(() => {
    const reload = () => setVersion((v) => v + 1);
    window.addEventListener(COLLABORATIONS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(COLLABORATIONS_CHANGED_EVENT, reload);
  }, []);

  const changed = async () => {
    announceCollaborationsChanged();
    onChange?.();
  };

  if (!data || (!data.canCollaborate && data.collaborations.length === 0)) return null;

  const start = async (c: CollaborationChip) => {
    try {
      await postJson(`/api/tasks/${taskId}/collaborations/${c.delegationId}`, { action: "start" });
      toast.success(`${c.partnerOrgName ?? "The partner"} has been invited`);
      await changed();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const end = async (reason: string) => {
    if (!ending) return;
    try {
      await postJson(`/api/tasks/${ending.subtaskId}/delegations/${ending.delegationId}/revoke`, { reason });
      toast.success(ending.status === "active" ? "Collaboration stopped" : "Collaboration withdrawn");
      setEnding(null);
      await changed();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const submitDialog = async (body: {
    targetOrgId: string;
    columns: CollaborationColumn[];
    onHold: boolean;
    waitingNote: string | null;
  }) => {
    try {
      if (dialog?.mode === "continue") {
        await postJson(`/api/tasks/${taskId}/collaborations/${dialog.from.delegationId}`, { action: "continue", ...body });
      } else {
        await postJson(`/api/tasks/${taskId}/collaborations`, body);
      }
      toast.success(body.onHold ? "Collaboration prepared and on hold" : "Collaboration created. The partner has been invited.");
      setDialog(null);
      await changed();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  // An organization not connected yet, found by name/code or through a person's email: one request
  // sends the invitation and, when it can, the task with it.
  const invite = async (target: { email: string } | { organization: { id: string; name: string } }) => {
    if (!data.actingOrgId) {
      toast.error("Organization context not resolved");
      return;
    }
    const byEmail = "email" in target;
    try {
      const res = await fetch(`/api/organizations/${data.actingOrgId}/delegation-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(byEmail ? { email: target.email, taskId } : { targetOrgId: target.organization.id, taskId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Failed to send the invitation");
      const who = byEmail ? target.email : target.organization.name;
      toast.success(
        json.taskShared
          ? `${byEmail ? "Invitation" : "Request"} sent to ${who}. The task is shared when they accept.`
          : `${byEmail ? "Invitation" : "Request"} sent to ${who}. Once you are connected, you can collaborate on this task with them.`
      );
      setDialog(null);
      await changed();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const moveOriginalToDone = async () => {
    if (!data.doneSuggestion) return;
    setMovingToDone(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ columnId: data.doneSuggestion.columnId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not move the task");
      toast.success(`Moved to ${data.doneSuggestion.columnName}`);
      await changed();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setMovingToDone(false);
    }
  };

  const isOpen = (s: CollaborationStatus) => s === "on_hold" || s === "pending" || s === "active";
  // On a stopped task (read-only) its collaborator still decides about the collaborations it
  // started from it; it only starts no new ones.
  const manage = Boolean(data.canManage ?? data.canCollaborate) && (!readOnly || Boolean(data.stoppedTask));
  const canStartNew = data.canCollaborate && !readOnly;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">Collaborations</span>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" className="text-muted-foreground hover:text-foreground" aria-label="About collaborations">
              <Info className="h-3.5 w-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs text-xs">{data.infoText}</TooltipContent>
        </Tooltip>
      </div>

      {data.stoppedTask && manage && data.collaborations.some((c) => isOpen(c.status)) && (
        <p className="text-xs text-muted-foreground" data-testid="stopped-task-collaborations-note">
          This task was stopped, but the collaborations you started from it are still running. Let them know, then
          stop them or keep working with them: it is your decision.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {data.collaborations.map((c) => (
          <div
            key={c.delegationId}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-md border pl-2.5 pr-1 text-xs font-medium transition-shadow",
              STATUS_STYLE[c.status],
              c.subtaskId === openSubtaskId && "shadow-sm ring-2 ring-primary ring-offset-2 ring-offset-background"
            )}
            data-testid="collaboration-chip"
            data-status={c.status}
            data-open={c.subtaskId === openSubtaskId ? "true" : undefined}
          >
            <Handshake className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <Link
              href={collaborationSplitHref(taskId, c.subtaskId)}
              replace={openSubtaskId !== null}
              scroll={false}
              className="underline-offset-2 hover:underline"
              aria-current={c.subtaskId === openSubtaskId ? "true" : undefined}
              aria-label={
                c.subtaskId === openSubtaskId
                  ? `The collaboration with ${partnerLabel(c)}, open on the right`
                  : `Open the collaboration with ${partnerLabel(c)} next to this task`
              }
            >
              {partnerLabel(c)}
            </Link>
            <span
              className="rounded-sm bg-background/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
              title={c.status === "active" ? `Active · in ${c.columnName ?? "a column"}` : undefined}
            >
              {stateLabel(c)}
            </span>
            {c.waitingNote && isOpen(c.status) && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Hourglass className="h-3.5 w-3.5 text-muted-foreground" aria-label={`Waiting on: ${c.waitingNote}`} />
                </TooltipTrigger>
                <TooltipContent className="max-w-xs text-xs">Waiting on: {c.waitingNote}</TooltipContent>
              </Tooltip>
            )}
            {c.endedReason && !isOpen(c.status) && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Info className="h-3.5 w-3.5 text-muted-foreground" aria-label={`Reason: ${c.endedReason}`} />
                </TooltipTrigger>
                <TooltipContent className="max-w-xs text-xs">Reason: {c.endedReason}</TooltipContent>
              </Tooltip>
            )}
            {manage && (isOpen(c.status) || canStartNew) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="rounded-sm p-0.5 text-muted-foreground hover:bg-background/60 hover:text-foreground"
                    aria-label={`Actions for the collaboration with ${c.partnerOrgName ?? "partner"}`}
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {c.status === "on_hold" && <DropdownMenuItem onSelect={() => void start(c)}>Start and invite</DropdownMenuItem>}
                  {isOpen(c.status) && (
                    <DropdownMenuItem onSelect={() => setNoteFor(c)}>
                      {c.waitingNote ? "Edit waiting note" : "Add waiting note"}
                    </DropdownMenuItem>
                  )}
                  {isOpen(c.status) && <DropdownMenuItem onSelect={() => setColumnsFor(c)}>Manage columns…</DropdownMenuItem>}
                  {isOpen(c.status) && data.collaborations.length > 1 && (
                    <DropdownMenuItem onSelect={() => setHandOverTo(c)}>Hand over…</DropdownMenuItem>
                  )}
                  {isOpen(c.status) && (
                    <DropdownMenuItem className="text-destructive" onSelect={() => setEnding(c)}>
                      {c.status === "active" ? "Stop collaboration" : "Withdraw"}
                    </DropdownMenuItem>
                  )}
                  {!isOpen(c.status) && canStartNew && (
                    <DropdownMenuItem onSelect={() => setDialog({ mode: "continue", from: c })}>
                      Continue as new collaboration
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        ))}

        {canStartNew && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1 border-dashed text-xs"
            onClick={() => setDialog({ mode: "create" })}
          >
            <Plus className="h-3.5 w-3.5" />
            Collaborate
          </Button>
        )}
      </div>

      {manage && data.doneSuggestion && !doneDismissed && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs"
          data-testid="collaborations-done-suggestion"
        >
          <span className="text-foreground">Every collaboration is done. Move this task to {data.doneSuggestion.columnName}?</span>
          <span className="flex gap-1.5">
            <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setDoneDismissed(true)} disabled={movingToDone}>
              Not now
            </Button>
            <Button type="button" size="sm" className="h-7 text-xs" onClick={() => void moveOriginalToDone()} disabled={movingToDone}>
              Move to {data.doneSuggestion.columnName}
            </Button>
          </span>
        </div>
      )}

      <CollaborateDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        mode={dialog?.mode ?? "create"}
        candidateOrgs={data.candidateOrgs}
        partnersWithBoard={data.partnersWithBoard ?? []}
        defaultColumns={data.defaultColumns}
        infoText={data.infoText}
        onSubmit={submitDialog}
        onInvite={invite}
        inviterOrgId={data.actingOrgId ?? null}
      />

      {columnsFor && (
        <ManageColumnsDialog
          open={columnsFor !== null}
          onOpenChange={(open) => !open && setColumnsFor(null)}
          boardId={columnsFor.boardId}
          partnerName={partnerLabel(columnsFor)}
          onChanged={() => void changed()}
        />
      )}

      <HandOverDialog
        open={handOverTo !== null}
        onOpenChange={(open) => !open && setHandOverTo(null)}
        taskId={taskId}
        to={handOverTo ? { delegationId: handOverTo.delegationId, partnerName: partnerLabel(handOverTo) } : null}
        onDone={() => void changed()}
      />

      <ReasonDialog
        open={ending !== null}
        onOpenChange={(open) => !open && setEnding(null)}
        title={ending?.status === "active" ? "Stop collaboration" : "Withdraw collaboration"}
        description={
          <>
            {ending?.status === "active" ? "Stop working with " : "Withdraw the collaboration with "}
            <strong>{ending?.partnerOrgName ?? "this partner"}</strong> on this task?
          </>
        }
        confirmLabel={ending?.status === "active" ? "Stop collaboration" : "Withdraw"}
        onConfirm={end}
      />

      <WaitingNoteDialog
        open={noteFor !== null}
        onOpenChange={(open) => !open && setNoteFor(null)}
        taskId={taskId}
        delegationId={noteFor?.delegationId ?? ""}
        partnerName={noteFor ? partnerLabel(noteFor) : "The partner"}
        currentNote={noteFor?.waitingNote ?? null}
        onSaved={() => void changed()}
      />
    </div>
  );
}
