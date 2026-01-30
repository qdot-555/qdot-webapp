"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Trash2, Plus, Loader2, GripVertical } from "lucide-react";
import { useCreateColumn, useDeleteColumn, type CustomColumn } from "@/lib/hooks/useCredentials";

interface CustomColumnDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  columns: CustomColumn[];
}

const COLUMN_TYPES = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "email", label: "Email" },
  { value: "url", label: "URL" },
  { value: "boolean", label: "Yes/No" },
  { value: "password", label: "Password (Encrypted)" },
] as const;

export function CustomColumnDialog({ open, onOpenChange, orgId, columns }: CustomColumnDialogProps) {
  const createColumn = useCreateColumn();
  const deleteColumn = useDeleteColumn(orgId);
  
  const [newColumnName, setNewColumnName] = useState("");
  const [newColumnType, setNewColumnType] = useState<CustomColumn["columnType"]>("text");
  const [newColumnRequired, setNewColumnRequired] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleAddColumn = async () => {
    if (!newColumnName.trim()) return;
    
    try {
      await createColumn.mutateAsync({
        orgId,
        columnName: newColumnName.trim(),
        columnType: newColumnType,
        isRequired: newColumnRequired,
      });
      setNewColumnName("");
      setNewColumnType("text");
      setNewColumnRequired(false);
    } catch {
      // Error handled by mutation
    }
  };

  const handleDeleteColumn = async (columnId: string) => {
    setDeletingId(columnId);
    try {
      await deleteColumn.mutateAsync(columnId);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Manage Custom Columns</DialogTitle>
          <DialogDescription>
            Add custom columns to store additional information for your credentials.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Existing columns */}
          {columns.length > 0 && (
            <div className="space-y-2">
              <Label className="text-sm font-medium">Current Columns</Label>
              <div className="rounded-md border">
                {columns.map((col, index) => (
                  <div
                    key={col.id}
                    className={`flex items-center justify-between gap-3 p-3 ${index !== columns.length - 1 ? "border-b" : ""}`}
                  >
                    <div className="flex items-center gap-3">
                      <GripVertical className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <p className="font-medium text-sm">{col.columnName}</p>
                        <p className="text-xs text-muted-foreground">
                          {COLUMN_TYPES.find((t) => t.value === col.columnType)?.label || col.columnType}
                          {col.isRequired && " • Required"}
                        </p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive"
                      onClick={() => handleDeleteColumn(col.id)}
                      disabled={deletingId === col.id}
                    >
                      {deletingId === col.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Add new column form */}
          <div className="space-y-3 rounded-md border p-4">
            <Label className="text-sm font-medium">Add New Column</Label>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="columnName" className="text-xs">Column Name</Label>
                <Input
                  id="columnName"
                  value={newColumnName}
                  onChange={(e) => setNewColumnName(e.target.value)}
                  placeholder="e.g., GST Number"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="columnType" className="text-xs">Type</Label>
                <Select value={newColumnType} onValueChange={(v) => setNewColumnType(v as CustomColumn["columnType"])}>
                  <SelectTrigger id="columnType">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COLUMN_TYPES.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="required"
                  checked={newColumnRequired}
                  onCheckedChange={(c) => setNewColumnRequired(c === true)}
                />
                <Label htmlFor="required" className="text-sm cursor-pointer">Required field</Label>
              </div>
              <Button
                size="sm"
                onClick={handleAddColumn}
                disabled={!newColumnName.trim() || createColumn.isPending}
              >
                {createColumn.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="mr-2 h-4 w-4" />
                )}
                Add Column
              </Button>
            </div>
          </div>

          {columns.length === 0 && (
            <p className="text-center text-sm text-muted-foreground py-4">
              No custom columns yet. Add one above to get started.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

