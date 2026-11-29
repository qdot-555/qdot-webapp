"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRightLeft,
  ChevronsLeft,
  ChevronsRight,
  Columns3,
  Handshake,
  Hourglass,
  Info,
  MoreHorizontal,
  Pencil,
  Play,
  ShieldAlert,
  Square,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TaskDetailClient, type TaskDetailClientProps } from "@/app/tasks/[taskId]/TaskDetailClient";
import { collaborationSplitHref } from "@/lib/tasks/collaboration-links";
import { useReturnTo } from "@/lib/navigation/previous-location";
import { ManageColumnsDialog } from "./ManageColumnsDialog";
import { CollaborationPanel } from "./CollaborationPanel";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TaskEscalatePanel } from "@/components/board/TaskEscalatePanel";
import { HandOverDialog } from "./HandOverDialog";
import { ReasonDialog } from "./ReasonDialog";
import { COLLABORATIONS_CHANGED_EVENT, WaitingNoteDialog, announceCollaborationsChanged } from "./WaitingNoteDialog";

type CollaborationStatus = "on_hold" | "pending" | "active" | "declined" | "revoked";

export type SplitCollaboration = {
  subtaskId: string;
  delegationId: string;
  partnerOrgName: string | null;
  status: CollaborationStatus;
  waitingNote: string | null;
  endedReason: string | null;
  /** The collaboration's current column (where the partner is). */
  columnName: string | null;
};

const splitStateLabel = (c: SplitCollaboration) => (c.status === "active" && c.columnName ? c.columnName : STATUS_LABEL[c.status]);

const isOpenStatus = (s: CollaborationStatus) => s === "on_hold" || s === "pending" || s === "active";

const STATUS_LABEL: Record<CollaborationStatus, string> = {
  on_hold: "On hold",
  pending: "Invited",
  active: "Active",
  declined: "Declined",
  revoked: "Stopped",
};

export interface CollaborationSplitViewProps {
  taskId: string;
  original: TaskDetailClientProps;
  /** "Original", or "From <org>" when the left task is itself a collaboration. */
  originalLabel: string;
  /** Where leaving the split view goes: the original on its board. */
  originalHref: string;
  collaborations: SplitCollaboration[];
  /** Owner or admin of the organization that started the collaborations: may act on them. */
  canManage: boolean;
  selected: { collaboration: SplitCollaboration; props: TaskDetailClientProps } | null;
  /** Opened from a partnership board: switching collaborations keeps Back pointing there. */
  returnTo?: string | null;
}

const HEADER_BUTTON = "h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground";

/** The state tag next to the partner: its column while active, else the collaboration's status. */
const STATE_TAG_STYLE: Record<CollaborationStatus, string> = {
  active: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  on_hold: "border-slate-400/40 bg-slate-500/10 text-slate-600 dark:text-slate-300",
  declined: "border-border bg-muted text-muted-foreground",
  revoked: "border-border bg-muted text-muted-foreground",
};

const STORAGE_KEY = "collab-split:left-pct";
const DEFAULT_LEFT_PCT = 40;
const MIN_PCT = 20;
const MAX_PCT = 75;
const clampPct = (v: number) => Math.min(MAX_PCT, Math.max(MIN_PCT, v));

/**
 * The collaboration split view (design §5.2): the original task in the left column, one of its
 * collaborations in the right. The divider resizes them (drag or arrow keys; remembered per
 * browser), the original collapses to a strip, and phones get a toggle instead of columns. The
 * original is the ordinary task panel; the collaboration is a collaboration panel (where the
 * partner is, the brief, what the pair shares), never a second copy of the task.
 */
export function CollaborationSplitView({
  taskId,
  original,
  originalLabel,
  originalHref,
  collaborations,
  canManage,
  selected,
  returnTo = null,
}: CollaborationSplitViewProps) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const leftPctRef = useRef(DEFAULT_LEFT_PCT);
  const [collapsed, setCollapsed] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [handOverOpen, setHandOverOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [starting, setStarting] = useState(false);
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<"original" | "collaboration">(selected ? "collaboration" : "original");

  // The width lives in a CSS variable, so dragging never re-renders the two task panels.
  const applyPct = (pct: number) => {
    leftPctRef.current = clampPct(pct);
    containerRef.current?.style.setProperty("--split-left", `${leftPctRef.current}%`);
  };
  const savePct = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(Math.round(leftPctRef.current)));
    } catch {
      // Private mode or blocked storage: the split just isn't remembered.
    }
  };

  useEffect(() => {
    try {
      const stored = Number(window.localStorage.getItem(STORAGE_KEY));
      if (stored) applyPct(stored);
    } catch {
      // Keep the default split.
    }
  }, []);

  const onDividerPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (collapsed) return;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDividerPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0) applyPct(((e.clientX - rect.left) / rect.width) * 100);
  };
  const onDividerPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    savePct();
  };
  const onDividerKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    applyPct(leftPctRef.current + (e.key === "ArrowLeft" ? -5 : 5));
    savePct();
  };

  // A change from the chips on the left (or from here) reloads this page's collaborations.
  useEffect(() => {
    const reload = () => router.refresh();
    window.addEventListener(COLLABORATIONS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(COLLABORATIONS_CHANGED_EVENT, reload);
  }, [router]);

  const current = selected?.collaboration ?? null;
  const partnerName =
    current?.partnerOrgName ?? (current && (current.status === "pending" || current.status === "on_hold") ? "Invited organization" : "Partner");
  const canAct = canManage && current !== null && isOpenStatus(current.status);
  const canHandOver = canAct && collaborations.filter((c) => isOpenStatus(c.status)).length > 1;

  const start = async () => {
    if (!current) return;
    setStarting(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}/collaborations/${current.delegationId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "start" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Could not start the collaboration");
      toast.success(`${partnerName} has been invited`);
      announceCollaborationsChanged();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setStarting(false);
    }
  };

  const end = async (reason: string) => {
    if (!current) return;
    try {
      const res = await fetch(`/api/tasks/${current.subtaskId}/delegations/${current.delegationId}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Could not stop the collaboration");
      toast.success(current.status === "active" ? "Collaboration stopped" : "Collaboration withdrawn");
      setEnding(false);
      announceCollaborationsChanged();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const switchTo = (subtaskId: string) =>
    router.replace(`${collaborationSplitHref(taskId, subtaskId)}${returnTo ? `&back=${encodeURIComponent(returnTo)}` : ""}`, { scroll: false });
  // Back to the task (or board) it was opened from: pops history when that is where the user came
  // from, so the header's Back afterwards leaves instead of returning here.
  const close = useReturnTo(originalHref);

  return (
    // The page's own height is the viewport (no screen-height app shell around it), so each
    // column below scrolls on its own and keeps its Save bar in view.
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-background" data-testid="collaboration-split-view">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-background px-3 py-2 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 text-muted-foreground" onClick={close}>
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>
          <h1 className="truncate text-sm font-semibold text-foreground">{original.task.title}</h1>
        </div>
        {/* Phones: one task at a time. */}
        <div className="flex rounded-md border border-border p-0.5 text-xs lg:hidden" role="tablist" aria-label="Show">
          {(["original", "collaboration"] as const).map((pane) => (
            <button
              key={pane}
              type="button"
              role="tab"
              aria-selected={mobilePane === pane}
              disabled={pane === "collaboration" && !selected}
              onClick={() => setMobilePane(pane)}
              className={cn(
                "rounded px-2.5 py-1 font-medium",
                mobilePane === pane ? "bg-muted text-foreground" : "text-muted-foreground"
              )}
            >
              {pane === "original" ? originalLabel : "Collaboration"}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative flex min-h-0 flex-1 overflow-hidden"
        style={{ ["--split-left" as string]: `${DEFAULT_LEFT_PCT}%` }}
      >
        {/* Left: the original (a strip when collapsed). */}
        <div
          className={cn(
            "min-h-0 min-w-0 shrink-0 flex-col border-r border-border",
            mobilePane === "original" ? "flex w-full" : "hidden",
            "lg:flex",
            collapsed ? "lg:w-14" : "lg:w-[var(--split-left)]"
          )}
        >
          <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/30 px-3">
            {!collapsed && (
              <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {originalLabel}
              </span>
            )}

            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="hidden rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground lg:inline-flex"
              aria-label={collapsed ? "Expand the original" : "Collapse the original"}
              aria-expanded={!collapsed}
            >
              {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
            </button>
          </div>
          {collapsed ? (
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              className="hidden flex-1 flex-col items-center gap-2 py-3 text-xs text-muted-foreground hover:bg-muted/40 lg:flex"
              aria-label={`Expand ${original.task.title}`}
            >
              <span className="[writing-mode:vertical-rl] rotate-180 truncate font-medium text-foreground">
                {original.task.title}
              </span>
              <span className="[writing-mode:vertical-rl] rotate-180">{original.column.name}</span>
            </button>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <TaskDetailClient {...original} presentation="panel" onClose={close} />
            </div>
          )}
        </div>

        {/* Divider: drag, or focus it and use the arrow keys. */}
        {!collapsed && selected && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize the two tasks"
            tabIndex={0}
            onPointerDown={onDividerPointerDown}
            onPointerMove={onDividerPointerMove}
            onPointerUp={onDividerPointerUp}
            onKeyDown={onDividerKeyDown}
            className="hidden w-1.5 shrink-0 cursor-col-resize bg-border/40 transition-colors hover:bg-primary/40 focus-visible:bg-primary/60 focus-visible:outline-none lg:block"
          />
        )}

        {/* Right: the chosen collaboration, marked as shared so the two sides never look alike. */}
        <div
          className={cn(
            "min-h-0 min-w-0 flex-1 flex-col border-t-2 border-emerald-500/60",
            mobilePane === "collaboration" ? "flex" : "hidden",
            "lg:flex"
          )}
          data-testid="collaboration-column"
        >
          {selected ? (
            <>
              <div className="@container flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-3">
                <div className="flex min-w-0 items-center gap-2 text-xs">
                  {/* Green marks the shared side; everything else is the app's ordinary look. */}
                  <span className="flex shrink-0 items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                    <Handshake className="h-3.5 w-3.5" aria-hidden />
                    <span className="hidden @md:inline">Shared with</span>
                  </span>
                  {collaborations.length > 1 ? (
                    <select
                      value={selected.collaboration.subtaskId}
                      onChange={(e) => switchTo(e.target.value)}
                      className="min-w-0 max-w-[14rem] truncate rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
                      aria-label="Collaboration shown"
                    >
                      {collaborations.map((c) => (
                        <option key={c.subtaskId} value={c.subtaskId}>
                          {c.partnerOrgName ?? "Invited organization"}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="truncate font-medium text-foreground">{partnerName}</span>
                  )}
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      STATE_TAG_STYLE[selected.collaboration.status]
                    )}
                    data-testid="collaboration-state"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
                    {splitStateLabel(selected.collaboration)}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  {canAct && current?.status === "on_hold" && (
                    <Button type="button" variant="ghost" size="sm" className={HEADER_BUTTON} onClick={start} disabled={starting}>
                      <Play className="h-3.5 w-3.5" />
                      Start
                    </Button>
                  )}
                  {canAct && !current?.waitingNote && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={HEADER_BUTTON}
                      onClick={() => setNoteOpen(true)}
                      aria-label="Waiting note"
                      title="Add a waiting note"
                    >
                      <Hourglass className="h-3.5 w-3.5" />
                      <span className="hidden @xl:inline">Waiting note</span>
                    </Button>
                  )}
                  {current?.status === "active" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={HEADER_BUTTON}
                      onClick={() => setEscalateOpen(true)}
                      aria-label="Escalate"
                      title={`Escalate to ${partnerName}`}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span className="hidden @xl:inline">Escalate</span>
                    </Button>
                  )}
                  {current && isOpenStatus(current.status) && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button type="button" variant="ghost" size="sm" className={cn(HEADER_BUTTON, "px-1.5")} aria-label="More actions">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48">
                        {canHandOver && (
                          <DropdownMenuItem onSelect={() => setHandOverOpen(true)}>
                            <ArrowRightLeft className="h-3.5 w-3.5" />
                            Hand over…
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onSelect={() => setColumnsOpen(true)}>
                          <Columns3 className="h-3.5 w-3.5" />
                          Columns…
                        </DropdownMenuItem>
                        {canAct && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setEnding(true)}>
                              <Square className="h-3.5 w-3.5" />
                              {current.status === "active" ? "Stop collaboration…" : "Withdraw invitation…"}
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                  <button
                    type="button"
                    onClick={close}
                    className="ml-0.5 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="Close the collaboration"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <ManageColumnsDialog
                  open={columnsOpen}
                  onOpenChange={setColumnsOpen}
                  boardId={selected.props.boardId}
                  partnerName={selected.collaboration.partnerOrgName ?? "your partner"}
                  onChanged={() => announceCollaborationsChanged()}
                />
              </div>
              {current?.waitingNote && isOpenStatus(current.status) && (
                <div className="flex shrink-0 items-start gap-2 border-b border-amber-500/20 bg-amber-500/[0.07] px-3 py-1.5 text-xs" data-testid="collaboration-waiting-note">
                  <Hourglass className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
                  <p className="min-w-0 flex-1 text-muted-foreground">
                    Waiting on: <span className="text-foreground">{current.waitingNote}</span>
                    <span className="ml-1 text-[11px]">({partnerName} sees this)</span>
                  </p>
                  {canAct && (
                    <button
                      type="button"
                      onClick={() => setNoteOpen(true)}
                      className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-medium text-foreground hover:bg-amber-500/15"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit note
                    </button>
                  )}
                </div>
              )}
              {current?.endedReason && !isOpenStatus(current.status) && (
                <div className="flex shrink-0 items-start gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  <p className="min-w-0 flex-1">
                    {current.status === "declined" ? "Declined" : "Stopped"}: <span className="text-foreground">{current.endedReason}</span>
                  </p>
                </div>
              )}
              {current?.status === "active" && (
                <Dialog open={escalateOpen} onOpenChange={setEscalateOpen}>
                  <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
                    <DialogHeader>
                      <DialogTitle>Escalate to {partnerName}</DialogTitle>
                      <DialogDescription>
                        Recorded on this collaboration: only your organization and {partnerName} see it.
                      </DialogDescription>
                    </DialogHeader>
                    <TaskEscalatePanel task={selected.props.task} currentUserId={selected.props.currentUserId} />
                  </DialogContent>
                </Dialog>
              )}
              {canAct && current && (
                <>
                  <WaitingNoteDialog
                    open={noteOpen}
                    onOpenChange={setNoteOpen}
                    taskId={taskId}
                    delegationId={current.delegationId}
                    partnerName={partnerName}
                    currentNote={current.waitingNote}
                    onSaved={announceCollaborationsChanged}
                  />
                  <HandOverDialog
                    open={handOverOpen}
                    onOpenChange={setHandOverOpen}
                    taskId={taskId}
                    to={{ delegationId: current.delegationId, partnerName }}
                    onDone={announceCollaborationsChanged}
                  />
                  <ReasonDialog
                    open={ending}
                    onOpenChange={setEnding}
                    title={current.status === "active" ? "Stop collaboration" : "Withdraw collaboration"}
                    description={
                      <>
                        {current.status === "active" ? "Stop working with " : "Withdraw the collaboration with "}
                        <strong>{partnerName}</strong> on this task?
                      </>
                    }
                    confirmLabel={current.status === "active" ? "Stop collaboration" : "Withdraw"}
                    onConfirm={end}
                  />
                </>
              )}
              <div className="flex min-h-0 flex-1 flex-col">
                <CollaborationPanel
                  key={selected.collaboration.subtaskId}
                  task={selected.props.task}
                  columns={selected.props.columns?.length ? selected.props.columns : [selected.props.column]}
                  partnerName={partnerName}
                  currentUserId={selected.props.currentUserId}
                  editableFields={selected.props.editableFields}
                  open={isOpenStatus(selected.collaboration.status)}
                  onChanged={announceCollaborationsChanged}
                />
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
              <Handshake className="h-8 w-8" aria-hidden />
              {collaborations.length === 0 ? (
                <p>This task has no collaborations yet. Use Collaborate on the task to start one.</p>
              ) : (
                <>
                  <p>Choose a collaboration to open next to the original.</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {collaborations.map((c) => (
                      <Button key={c.subtaskId} size="sm" variant="outline" onClick={() => switchTo(c.subtaskId)}>
                        {(c.partnerOrgName ?? "Partner") + " · " + splitStateLabel(c)}
                      </Button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
