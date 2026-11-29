"use client";

import { Copy, MoreHorizontal, Pencil, Plus, Repeat, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * The board's "⋯" menu, shared by the owner's board and a collaborator's projection. With
 * `disabledReason`, every option is shown but disabled (a collaborator sees the same menu, but
 * the board belongs to the owner's team; the server refuses these actions regardless).
 */
export function BoardMenu({
  canManageWorkflow,
  onRenameBoard,
  onDuplicateBoard,
  onOpenBoardSettings,
  onAddColumn,
  showDevRecurring,
  onRunDevRecurring,
  disabledReason,
  extraItems,
}: {
  readonly canManageWorkflow: boolean;
  readonly onRenameBoard?: () => void;
  readonly onDuplicateBoard?: () => void;
  readonly onOpenBoardSettings?: () => void;
  readonly onAddColumn?: () => void;
  readonly showDevRecurring: boolean;
  readonly onRunDevRecurring?: () => void;
  /** Show every option disabled, with this note (a collaborator's view of another team's board). */
  readonly disabledReason?: string;
  /** Items shown first, always enabled (e.g. a link to the partner's details). */
  readonly extraItems?: React.ReactNode;
}) {
  const off = Boolean(disabledReason);
  const showManage = off || canManageWorkflow;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" className="h-9 w-9 shrink-0" aria-label="Board menu">
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {extraItems ? (
          <>
            {extraItems}
            <DropdownMenuSeparator />
          </>
        ) : null}
        {showManage && (off || onRenameBoard) ? (
          <DropdownMenuItem disabled={off} onClick={onRenameBoard}>
            <Pencil className="h-4 w-4" />
            Rename board
          </DropdownMenuItem>
        ) : null}
        {showManage ? (
          <DropdownMenuItem disabled={off} onClick={onDuplicateBoard}>
            <Copy className="h-4 w-4" />
            Duplicate board
          </DropdownMenuItem>
        ) : null}
        {showManage ? (
          <DropdownMenuItem disabled={off} onClick={onOpenBoardSettings}>
            <Settings className="h-4 w-4" />
            Board settings
          </DropdownMenuItem>
        ) : null}
        {showManage ? <DropdownMenuSeparator /> : null}
        <DropdownMenuItem disabled={off} onClick={onAddColumn}>
          <Plus className="h-4 w-4" />
          Add column
        </DropdownMenuItem>
        {showDevRecurring ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={off} onClick={onRunDevRecurring}>
              <Repeat className="h-4 w-4" />
              Run recurring (dev)
            </DropdownMenuItem>
          </>
        ) : null}
        {off ? <p className="max-w-56 px-2 pb-1.5 pt-1 text-[11px] leading-snug text-muted-foreground">{disabledReason}</p> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
