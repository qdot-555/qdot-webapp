"use client";

import { DragOverlay } from "@dnd-kit/core";
import { Ban, GripVertical } from "lucide-react";

/**
 * The floating card that follows the pointer while a task is dragged between columns. Drawn
 * above the page, so the column's scroll area never clips it. Shared by the owner's board and
 * the collaborator board so dragging looks the same everywhere. Display only: what a drop may
 * do is decided by the board and the move API.
 */
export function BoardDragOverlay({ title, invalid = false }: { title: string | null | undefined; invalid?: boolean }) {
  return (
    <DragOverlay dropAnimation={null}>
      {title != null ? (
        <div
          className={`
            flex items-stretch gap-2 overflow-hidden rounded-lg border-2 p-3 pl-0 text-sm
            bg-card
            shadow-2xl
            rotate-[2deg] scale-105
            ${invalid ? "border-muted-foreground/50 ring-2 ring-muted-foreground/30" : "border-primary/40 ring-2 ring-primary/15"}
          `}
          style={{ minWidth: 220, maxWidth: 340 }}
          data-testid="board-drag-overlay"
        >
          <div className="-my-3 flex w-6 shrink-0 items-center justify-center border-r border-border/50 bg-muted/60 text-primary">
            <GripVertical className="h-4 w-4" aria-hidden />
          </div>
          <span className="min-w-0 flex-1 font-medium leading-snug">{title}</span>
          {invalid && (
            <div className="mt-2 flex items-center gap-1.5 rounded-md bg-muted/80 px-2 py-1 text-xs text-muted-foreground">
              <Ban className="h-3.5 w-3.5 shrink-0" />
              <span>Drop not allowed</span>
            </div>
          )}
        </div>
      ) : null}
    </DragOverlay>
  );
}
