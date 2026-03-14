"use client";

import { useDroppable } from "@dnd-kit/core";
import { Ban } from "lucide-react";

export function DroppableColumn({
  id,
  children,
  isDropDisabled,
  sourceColumnName,
  targetColumnName,
}: {
  readonly id: string;
  readonly children: React.ReactNode;
  readonly isDropDisabled?: boolean;
  readonly sourceColumnName?: string;
  readonly targetColumnName?: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const showInvalid = isDropDisabled && isOver;
  const showDisabled = isDropDisabled && !isOver;
  return (
    <div
      ref={setNodeRef}
      title={isDropDisabled ? "Workflow does not allow moving tasks here" : undefined}
      className={`relative flex-1 min-h-0 flex flex-col overflow-hidden rounded-b-lg transition-colors duration-150 ${
        showInvalid
          ? "bg-muted/60 ring-2 ring-dashed ring-muted-foreground/40 cursor-not-allowed"
          : showDisabled
            ? "opacity-60 ring-2 ring-dashed ring-muted-foreground/40 cursor-not-allowed"
            : isOver
              ? "bg-primary/5 ring-1 ring-inset ring-primary/20"
              : ""
      }`}
    >
      {showInvalid && sourceColumnName && targetColumnName ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-b-lg bg-muted/95 px-4 py-6 text-center">
          <Ban className="h-8 w-8 shrink-0 text-muted-foreground" />
          <p className="text-sm font-medium">Cannot drop here</p>
          <p className="text-xs text-muted-foreground max-w-[200px]">
            Workflow does not allow moving tasks from <strong>{sourceColumnName}</strong> to{" "}
            <strong>{targetColumnName}</strong>.
          </p>
        </div>
      ) : null}
      <div className="flex-1 overflow-y-auto px-3 py-2">
        {children}
      </div>
    </div>
  );
}
