"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Download, ShieldAlert } from "lucide-react";

const CONFIRM_TEXT = "CONFIRM";

export interface CredentialTypeForExport {
  id: string;
  name: string;
  slug: string;
}

interface ExportConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  credentialCount: number;
  onExportWithoutPasswords: () => void;
  onExportWithPasswords: () => void;
  isExporting: boolean;
  /** When true, show "Export multiple types" option with type selector */
  showExportAllOption?: boolean;
  exportAllMode?: boolean;
  onExportAllChange?: (checked: boolean) => void;
  /** Types available for multi-sheet export (when exportAllMode is true) */
  types?: CredentialTypeForExport[];
  /** Selected type IDs for multi-sheet export */
  selectedTypeIds?: string[];
  onSelectedTypeIdsChange?: (ids: string[]) => void;
}

export function ExportConfirmDialog({
  open,
  onOpenChange,
  credentialCount,
  onExportWithoutPasswords,
  onExportWithPasswords,
  isExporting,
  showExportAllOption,
  exportAllMode,
  onExportAllChange,
  types = [],
  selectedTypeIds = [],
  onSelectedTypeIdsChange,
}: ExportConfirmDialogProps) {
  const [confirmInput, setConfirmInput] = useState("");

  const canExportWithPasswords = confirmInput === CONFIRM_TEXT;
  const selectedCount = selectedTypeIds.length;
  const canExportMulti = !exportAllMode || selectedCount > 0;

  const toggleType = (typeId: string) => {
    if (!onSelectedTypeIdsChange) return;
    const next = selectedTypeIds.includes(typeId)
      ? selectedTypeIds.filter((id) => id !== typeId)
      : [...selectedTypeIds, typeId];
    onSelectedTypeIdsChange(next);
  };

  const selectAllTypes = () => {
    onSelectedTypeIdsChange?.(types.map((t) => t.id));
  };

  const deselectAllTypes = () => {
    onSelectedTypeIdsChange?.([]);
  };

  const handleExportWithout = () => {
    if (exportAllMode && selectedCount === 0) return;
    onExportWithoutPasswords();
    // Keep dialog open until parent clears isExporting (LongOp protocol).
  };

  const handleExportWith = () => {
    if (!canExportWithPasswords || (exportAllMode && selectedCount === 0)) return;
    onExportWithPasswords();
    // Keep dialog open until export finishes; reset confirm only when closed.
  };

  const handleOpenChange = (next: boolean) => {
    if (isExporting && !next) return; // block dismiss while exporting
    if (!next) setConfirmInput("");
    onOpenChange(next);
  };

  const exportDescription = exportAllMode
    ? selectedCount > 0
      ? `${selectedCount} type${selectedCount !== 1 ? "s" : ""} (separate sheets)`
      : "Select types to export"
    : `${credentialCount} credential${credentialCount !== 1 ? "s" : ""}`;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg min-w-0">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10">
              <Download className="h-5 w-5 text-primary" />
            </div>
            <DialogTitle>Export Credentials</DialogTitle>
          </div>
          <DialogDescription className="pt-2">
            Choose how to export {exportDescription}. Passwords can be included only after typing <strong>CONFIRM</strong> below.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 min-w-0">
          {showExportAllOption && onExportAllChange && (
            <div className="space-y-3">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="export-all"
                  checked={exportAllMode}
                  onCheckedChange={(c) => onExportAllChange(c === true)}
                />
                <Label htmlFor="export-all" className="cursor-pointer text-sm font-normal">
                  Export multiple types (separate sheets per type)
                </Label>
              </div>
              {exportAllMode && types.length > 0 && onSelectedTypeIdsChange && (
                <div className="rounded-md border p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-muted-foreground">Select types to export</Label>
                    <div className="flex gap-2">
                      <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={selectAllTypes}>
                        Select all
                      </Button>
                      <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={deselectAllTypes}>
                        Deselect all
                      </Button>
                    </div>
                  </div>
                  <ScrollArea className="h-32">
                    <div className="space-y-2 pr-2">
                      {types.map((type) => (
                        <div key={type.id} className="flex items-center space-x-2">
                          <Checkbox
                            id={`type-${type.id}`}
                            checked={selectedTypeIds.includes(type.id)}
                            onCheckedChange={() => toggleType(type.id)}
                          />
                          <Label htmlFor={`type-${type.id}`} className="cursor-pointer text-sm font-normal">
                            {type.name}
                          </Label>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                  {selectedCount === 0 && (
                    <p className="text-xs text-amber-600 dark:text-amber-400">Select at least one type to export</p>
                  )}
                </div>
              )}
            </div>
          )}
          <div className="space-y-2 min-w-0">
            <Label htmlFor="confirm-export">Type CONFIRM to export with passwords</Label>
            <Input
              id="confirm-export"
              placeholder="Type CONFIRM"
              value={confirmInput}
              onChange={(e) => setConfirmInput(e.target.value)}
              disabled={isExporting}
              className="font-mono w-full min-w-0"
              autoComplete="off"
            />
          </div>

          {canExportWithPasswords && (
            <div className="flex items-center gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-400">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Passwords will be exported in plain text. Handle the file securely.</span>
            </div>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2 sm:justify-end">
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={isExporting}>
            Cancel
          </Button>
          <Button variant="outline" onClick={handleExportWithout} loading={isExporting} loadingText="Preparing spreadsheet…" disabled={!canExportMulti}>
            Export without passwords
          </Button>
          <Button
            onClick={handleExportWith}
            loading={isExporting}
            loadingText="Preparing spreadsheet…"
            disabled={!canExportWithPasswords || !canExportMulti}
          >
            <Download className="mr-2 h-4 w-4" />
            Export with passwords
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
