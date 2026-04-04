"use client";

import { Paperclip, UserMinus, UserPlus } from "lucide-react";
import { formatRelativeTime } from "@/lib/format-relative-time";
import type { DelegationEntry, DelegationRelatedChangeValue } from "./board-types";

const RELATED_LABELS: Record<string, string> = {
  title: "Title",
  description: "Description",
  column: "Column",
  priority: "Priority",
  customer: "Customer",
  dueDate: "Due date",
};

function formatChangePair(v: DelegationRelatedChangeValue): string {
  const from = v.from ?? "—";
  const to = v.to ?? "—";
  return `${from} → ${to}`;
}

export function DelegationHistoryRow({
  entry,
  isLast,
}: {
  readonly entry: DelegationEntry;
  readonly isLast: boolean;
}) {
  const isInitialAssignment = !entry.fromAssigneeUserId && entry.toAssigneeUserId;
  const isUnassignment = entry.fromAssigneeUserId && !entry.toAssigneeUserId;
  const isReassignment = entry.fromAssigneeUserId && entry.toAssigneeUserId;
  const relatedKeys = entry.relatedChanges ? Object.keys(entry.relatedChanges) : [];

  return (
    <div className="relative flex gap-3 pb-3">
      {!isLast && (
        <div className="absolute bottom-0 left-[11px] top-6 w-px bg-border" />
      )}
      <div className="relative z-10 mt-1 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 border-background bg-muted">
        {isUnassignment ? (
          <UserMinus className="h-3 w-3 text-muted-foreground" />
        ) : (
          <UserPlus className="h-3 w-3 text-primary" />
        )}
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Delegation</p>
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
        {entry.reason && (
          <p className="mt-1.5 border-l-2 border-muted pl-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground/80">Reason: </span>
            {entry.reason}
          </p>
        )}
        {relatedKeys.length > 0 && (
          <ul className="mt-1.5 list-inside list-disc space-y-0.5 text-xs text-muted-foreground">
            {relatedKeys.map((key) => {
              const pair = entry.relatedChanges?.[key];
              if (!pair) return null;
              const label = RELATED_LABELS[key] ?? key;
              return (
                <li key={key}>
                  <span className="font-medium text-foreground/80">{label}: </span>
                  {formatChangePair(pair)}
                </li>
              );
            })}
          </ul>
        )}
        {entry.attachments?.length ? (
          <ul className="mt-1.5 space-y-1">
            {entry.attachments.map((att) => (
              <li key={att.id}>
                <a
                  href={att.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  <Paperclip className="h-3 w-3 shrink-0" />
                  <span className="truncate">{att.fileName}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        <p
          className="mt-0.5 text-xs text-muted-foreground"
          title={new Date(entry.createdAt).toLocaleString()}
        >
          {formatRelativeTime(entry.createdAt)}
        </p>
      </div>
    </div>
  );
}
