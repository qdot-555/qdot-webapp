"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Clock, Mail, Send, ShieldAlert, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import Link from "next/link";
import { API } from "@/lib/api-paths";
import { collaborationSplitHref } from "@/lib/tasks/collaboration-links";
import type { TaskDTO, TaskEscalationDTO } from "./board-types";

export interface TargetRecipientInfo {
  userId: string;
  name: string;
  email: string;
  roleLabel: string;
  avatarUrl?: string | null;
  /** A contact of the organization this task was delegated to (email not shown). */
  external?: boolean;
  organizationName?: string;
}

interface TaskEscalatePanelProps {
  task: TaskDTO;
  currentUserId?: string | null;
  onEscalated?: () => void;
}

const URGENCY_OPTIONS = [
  { value: "urgent", label: "🚨 Urgent - Needs Immediate Attention", badgeClass: "bg-red-500/10 text-red-500 border-red-500/20" },
  { value: "overdue", label: "⏰ Overdue - Delivery Delayed", badgeClass: "bg-amber-500/10 text-amber-500 border-amber-500/20" },
  { value: "blocker", label: "🛑 Blocker - Critical Issue / Stalled", badgeClass: "bg-rose-500/10 text-rose-500 border-rose-500/20" },
  { value: "standard", label: "📫 Follow-up - Status Reminder", badgeClass: "bg-blue-500/10 text-blue-500 border-blue-500/20" },
];

export function TaskEscalatePanel({ task, onEscalated }: TaskEscalatePanelProps) {
  const [urgencyLevel, setUrgencyLevel] = useState<string>("urgent");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [history, setHistory] = useState<TaskEscalationDTO[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [isCustomer, setIsCustomer] = useState(false);
  const [eligibleRecipients, setEligibleRecipients] = useState<TargetRecipientInfo[]>([]);
  const [selectedRecipientId, setSelectedRecipientId] = useState<string | null>(null);
  // Collaborations are escalated on the collaboration itself: offered when nobody is here.
  const [collaborations, setCollaborations] = useState<Array<{ subtaskId: string; partnerOrgName: string }>>([]);

  const isCompleted = Boolean(task.completedAt);

  const activeRecipient: TargetRecipientInfo | null =
    eligibleRecipients.find((r) => r.userId === selectedRecipientId) ??
    eligibleRecipients[0] ??
    null;

  // Callers enter the loading state: during render when the task changes, or in the escalate handler.
  const [historyFor, setHistoryFor] = useState(task.id);
  if (historyFor !== task.id) {
    setHistoryFor(task.id);
    setLoadingHistory(true);
  }

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch(API.TASK_ESCALATE(task.id));
      const data = await res.json();
      if (data.ok) {
        if (Array.isArray(data.escalations)) {
          setHistory(data.escalations);
        }
        if (typeof data.isCustomer === "boolean") {
          setIsCustomer(data.isCustomer);
        }
        if (Array.isArray(data.eligibleRecipients) && data.eligibleRecipients.length === 0 && !data.isCustomer) {
          void fetch(`/api/tasks/${task.id}/collaborations`)
            .then((r) => r.json())
            .then((c) => {
              if (!c?.ok || !Array.isArray(c.collaborations)) return;
              setCollaborations(
                c.collaborations
                  .filter((x: { status: string; partnerOrgName: string | null }) => x.status === "active" && x.partnerOrgName)
                  .map((x: { subtaskId: string; partnerOrgName: string }) => ({ subtaskId: x.subtaskId, partnerOrgName: x.partnerOrgName }))
              );
            })
            .catch(() => {});
        }
        if (Array.isArray(data.eligibleRecipients)) {
          setEligibleRecipients(data.eligibleRecipients);
          if (data.eligibleRecipients.length > 0) {
            setSelectedRecipientId((prev) =>
              prev && data.eligibleRecipients.some((r: TargetRecipientInfo) => r.userId === prev)
                ? prev
                : data.eligibleRecipients[0].userId
            );
          } else {
            setSelectedRecipientId(null);
          }
        } else if (data.targetRecipient) {
          setEligibleRecipients([data.targetRecipient]);
          setSelectedRecipientId(data.targetRecipient.userId);
        }
      }
    } catch {
      // Ignore background history load failure
    } finally {
      setLoadingHistory(false);
    }
  }, [task.id]);

  useEffect(() => {
    // loadHistory only sets state after its awaits (loading was set during render above).
    void (async () => {
      await loadHistory();
    })();
  }, [loadHistory]);

  const handleEscalate = async () => {
    if (!activeRecipient) {
      toast.error(
        isCustomer
          ? "Project lead contact information is not available."
          : "No collaborator assigned within boundary to escalate to."
      );
      return;
    }
    if (isCompleted) {
      toast.error("Completed tasks cannot be escalated.");
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch(API.TASK_ESCALATE(task.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientUserId: activeRecipient.userId,
          urgencyLevel,
          message: message.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to send escalation email");
      }

      toast.success(
        `Escalation notice sent via email & in-app notification to ${data.escalation?.recipientName || activeRecipient.name || activeRecipient.email}`
      );
      setMessage("");
      setLoadingHistory(true);
      await loadHistory();
      onEscalated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send escalation");
    } finally {
      setSubmitting(false);
    }
  };

  const headerTitle = isCustomer ? "Escalate to Project Lead" : "Task Escalation via Email";
  const headerSubtitle = isCustomer
    ? "Notify the project lead or admin directly when this task requires urgent attention or delivery is delayed."
    : "Notify your team's assignees, or the collaborator you shared this task with, when it needs urgent attention.";

  return (
    <div className="space-y-6 px-5 py-4 max-w-2xl">
      {/* Overview Info Header */}
      <div className="rounded-xl border border-border/80 bg-muted/30 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-red-500 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-foreground">
              {headerTitle}
            </h3>
            <p className="text-xs text-muted-foreground">
              {headerSubtitle}
            </p>
          </div>
        </div>

        {isCompleted ? (
          <div className="flex items-center gap-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>This task is completed. Escalation is disabled.</span>
          </div>
        ) : !activeRecipient ? (
          <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {!isCustomer && collaborations.length > 0 ? (
              <span data-testid="escalate-collaborations">
                Nobody else on your team is assigned. To escalate to a collaborator, open its collaboration and use
                Escalate there:{" "}
                {collaborations.map((c, i) => (
                  <span key={c.subtaskId}>
                    {i > 0 ? " · " : ""}
                    <Link href={collaborationSplitHref(task.id, c.subtaskId)} className="font-medium underline underline-offset-2">
                      {c.partnerOrgName}
                    </Link>
                  </span>
                ))}
              </span>
            ) : (
              <span>
                {isCustomer
                  ? "Project lead information not found for this task."
                  : "There is no one to escalate to: nobody else on your team is assigned, and the task is not delegated further."}
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-lg bg-background/80 border border-border/60 px-3.5 py-2.5">
            <div className="flex items-center gap-3">
              <Avatar className="h-8 w-8">
                <AvatarImage src={activeRecipient.avatarUrl ?? undefined} />
                <AvatarFallback className="text-xs bg-primary/10 text-primary font-medium">
                  {activeRecipient.name?.charAt(0) ?? "R"}
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  {activeRecipient.name}
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 bg-muted/50 font-normal">
                    {activeRecipient.roleLabel}
                  </Badge>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {activeRecipient.external
                    ? `Collaborator · ${activeRecipient.organizationName ?? activeRecipient.roleLabel}`
                    : activeRecipient.email || "No email"}
                </p>
              </div>
            </div>
            <Badge variant="secondary" className="text-xs font-normal">
              {activeRecipient.external ? "Collaborator" : "Your team"}
            </Badge>
          </div>
        )}
      </div>

      {/* Escalation Form */}
      {!isCompleted && activeRecipient ? (
        <div className="space-y-4 rounded-xl border border-border/70 bg-card p-4 shadow-xs">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
            <span>{isCustomer ? "Send Escalation to Project Lead" : "Send Escalation Notice"}</span>
            {eligibleRecipients.length > 1 && (
              <span className="text-[10px] text-muted-foreground font-normal lowercase flex items-center gap-1">
                <UserCheck className="h-3 w-3 text-primary" />
                {eligibleRecipients.length} recipients available
              </span>
            )}
          </h4>

          {/* Recipient Dropdown (When multiple people are available within the boundary) */}
          {eligibleRecipients.length > 1 && (
            <div className="space-y-1.5">
              <Label htmlFor="recipient-select" className="text-xs font-medium">
                Select Recipient
              </Label>
              <Select
                value={activeRecipient.userId}
                onValueChange={(val) => setSelectedRecipientId(val)}
                disabled={submitting}
              >
                <SelectTrigger id="recipient-select" className="w-full text-xs h-9 bg-background">
                  <SelectValue placeholder="Select recipient..." />
                </SelectTrigger>
                <SelectContent>
                  {eligibleRecipients.map((rec) => (
                    <SelectItem key={rec.userId} value={rec.userId} className="text-xs py-1.5">
                      <div className="flex items-center gap-2">
                        <Avatar className="h-5 w-5">
                          <AvatarImage src={rec.avatarUrl ?? undefined} />
                          <AvatarFallback className="text-[9px] bg-primary/10 text-primary">
                            {rec.name?.charAt(0) ?? "U"}
                          </AvatarFallback>
                        </Avatar>
                        <span className="font-medium text-foreground">{rec.name}</span>
                        {rec.email ? <span className="text-muted-foreground text-[11px]">({rec.email})</span> : null}
                        <Badge
                          variant="outline"
                          className="text-[9px] px-1.5 py-0 h-3.5 bg-muted/40 font-normal ml-auto"
                        >
                          {rec.roleLabel}
                        </Badge>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="urgency-select" className="text-xs font-medium">
              Urgency / Reason
            </Label>
            <Select value={urgencyLevel} onValueChange={setUrgencyLevel} disabled={submitting}>
              <SelectTrigger id="urgency-select" className="w-full text-xs h-9 bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {URGENCY_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="escalate-message" className="text-xs font-medium flex items-center justify-between">
              <span>Note / Reason for Delay (Optional)</span>
              <span className="text-[10px] text-muted-foreground">{message.length}/1000</span>
            </Label>
            <Textarea
              id="escalate-message"
              placeholder={
                isCustomer
                  ? "e.g. The milestone was scheduled for yesterday, please provide an updated delivery timeline."
                  : "e.g. Please expedite the QA review today as the client is expecting delivery by EOD."
              }
              rows={3}
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={submitting}
              className="resize-none text-xs bg-background"
            />
          </div>

          <div className="pt-1 flex items-center justify-between">
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              <Mail className="h-3 w-3" />
              {activeRecipient.external
                ? `Will be emailed to ${activeRecipient.name} at ${activeRecipient.organizationName ?? activeRecipient.roleLabel}`
                : `Will be dispatched to ${activeRecipient.email}`}
            </p>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              className="h-8 gap-1.5 text-xs font-medium"
              loading={submitting}
              loadingText="Sending Email…"
              onClick={handleEscalate}
            >
              <Send className="h-3.5 w-3.5" />
              {isCustomer ? "Escalate to Project Lead" : "Send Escalation Email"}
            </Button>
          </div>
        </div>
      ) : null}

      {/* Escalation History / Audit Trail */}
      <div className="space-y-3 pt-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
          <span>Escalation History</span>
          {!loadingHistory && history.length > 0 ? (
            <span className="text-[11px] font-normal lowercase">{history.length} record(s)</span>
          ) : null}
        </h4>

        {loadingHistory ? (
          <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
            <Clock className="h-4 w-4 animate-spin mr-2" />
            Loading history…
          </div>
        ) : history.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border/80 p-6 text-center text-xs text-muted-foreground">
            No escalations have been recorded for this task.
          </div>
        ) : (
          <ul className="space-y-2.5">
            {history.map((esc) => {
              const opt = UURGENCY_OPTIONS_LOOKUP.get(esc.urgencyLevel);
              const badgeStyle = opt?.badgeClass ?? "bg-red-500/10 text-red-500 border-red-500/20";

              return (
                <li
                  key={esc.id}
                  className="rounded-lg border border-border/60 bg-muted/20 p-3 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={`text-[10px] px-2 py-0.5 font-medium ${badgeStyle}`}>
                        {esc.urgencyLevel.toUpperCase()}
                      </Badge>
                      <span className="text-muted-foreground">
                        Escalated by <strong className="text-foreground">{esc.escalatorName}</strong> to{" "}
                        <strong className="text-foreground">{esc.recipientName}</strong>
                      </span>
                    </div>
                    <time className="text-[11px] text-muted-foreground">
                      {new Date(esc.createdAt).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </time>
                  </div>
                  {esc.message ? (
                    <p className="text-foreground/90 bg-background/60 rounded p-2 border border-border/40 text-[11px] leading-relaxed">
                      &ldquo;{esc.message}&rdquo;
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

const UURGENCY_OPTIONS_LOOKUP = new Map(
  URGENCY_OPTIONS.map((opt) => [opt.value, opt])
);
