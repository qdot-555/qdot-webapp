"use client";

import { useState } from "react";
import { UserMinus, UserPlus } from "lucide-react";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { diffAssignees } from "@/lib/tasks/assignees";
import type { PreviewMode } from "@/lib/files/preview";
import { FilePreviewDialog } from "@/components/files/FilePreviewDialog";
import type { DelegationEntry, DelegationPerson, DelegationRelatedChangeValue } from "./board-types";
import { AttachmentLink } from "./AttachmentLink";

type PreviewTarget = {
  fileName: string;
  downloadUrl: string;
  previewUrl: string;
  previewMode: Exclude<PreviewMode, "none">;
  storageProvider?: string;
  externalUrl?: string | null;
};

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

function namesOf(people: DelegationPerson[]): string {
  if (people.length === 0) return "Unassigned";
  return people.map((p) => p.displayName ?? "Unknown").join(", ");
}

export function DelegationHistoryRow({
  entry,
  isLast,
}: {
  readonly entry: DelegationEntry;
  readonly isLast: boolean;
}) {
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const fromIds = entry.fromAssignees.map((p) => p.userId);
  const toIds = entry.toAssignees.map((p) => p.userId);
  const { added, removed } = diffAssignees(fromIds, toIds);
  const isInitialAssignment = fromIds.length === 0 && toIds.length > 0;
  const isUnassignment = fromIds.length > 0 && toIds.length === 0;
  const isClearAndReplace = added.length > 0 && removed.length > 0;
  const relatedKeys = entry.relatedChanges ? Object.keys(entry.relatedChanges) : [];

  const addedNames = entry.toAssignees
    .filter((p) => added.includes(p.userId))
    .map((p) => p.displayName ?? "Unknown")
    .join(", ");
  const removedNames = entry.fromAssignees
    .filter((p) => removed.includes(p.userId))
    .map((p) => p.displayName ?? "Unknown")
    .join(", ");

  return (
    <div className="relative flex gap-3 pb-3">
      {!isLast && (
        <div className="absolute bottom-0 left-[11px] top-6 w-px bg-border" />
      )}
      <div className="relative z-10 mt-1 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 border-background bg-muted">
        {isUnassignment || (removed.length > 0 && added.length === 0) ? (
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
              <span className="font-medium">{namesOf(entry.toAssignees)}</span>
            </>
          )}
          {isUnassignment && (
            <>
              {" "}
              cleared assignees (
              <span className="font-medium">{namesOf(entry.fromAssignees)}</span>)
            </>
          )}
          {!isInitialAssignment && !isUnassignment && isClearAndReplace && (
            <>
              {" "}
              updated assignees
              {addedNames ? (
                <>
                  {" "}
                  — added <span className="font-medium">{addedNames}</span>
                </>
              ) : null}
              {removedNames ? (
                <>
                  {" "}
                  — removed <span className="font-medium">{removedNames}</span>
                </>
              ) : null}
            </>
          )}
          {!isInitialAssignment && !isUnassignment && !isClearAndReplace && added.length > 0 && (
            <>
              {" "}
              added <span className="font-medium">{addedNames}</span>
            </>
          )}
          {!isInitialAssignment && !isUnassignment && !isClearAndReplace && removed.length > 0 && (
            <>
              {" "}
              removed <span className="font-medium">{removedNames}</span>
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
                <AttachmentLink
                  fileName={att.fileName}
                  downloadUrl={att.downloadUrl}
                  contentType={att.contentType}
                  storageProvider={att.storageProvider}
                  externalUrl={att.externalUrl}
                  onPreview={setPreview}
                />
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

      <FilePreviewDialog
        open={!!preview}
        onOpenChange={(o) => !o && setPreview(null)}
        fileName={preview?.fileName ?? ""}
        previewMode={preview?.previewMode ?? "none"}
        previewUrl={preview?.previewUrl ?? ""}
        downloadUrl={preview?.downloadUrl}
        storageProvider={preview?.storageProvider}
        externalUrl={preview?.externalUrl}
      />
    </div>
  );
}
