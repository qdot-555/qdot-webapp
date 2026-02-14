"use client";

import { useState } from "react";
import {
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Loader2, GripVertical } from "lucide-react";
import { useCreateCredentialType } from "@/lib/hooks";

const FIELD_TYPES = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "date", label: "Date" },
  { value: "email", label: "Email" },
  { value: "url", label: "URL" },
  { value: "password", label: "Password" },
] as const;

type ColumnRow = {
  id: string;
  name: string;
  fieldType: (typeof FIELD_TYPES)[number]["value"];
};

function createEmptyRow(): ColumnRow {
  return {
    id: crypto.randomUUID(),
    name: "",
    fieldType: "text",
  };
}

function SortableColumnRow({
  row,
  onUpdate,
  onRemove,
  onFieldTypeChange,
  disabled,
  canRemove,
}: {
  row: ColumnRow;
  onUpdate: (name: string) => void;
  onRemove: () => void;
  onFieldTypeChange: (value: ColumnRow["fieldType"]) => void;
  disabled: boolean;
  canRemove: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row.id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-2 rounded-md bg-muted/30 p-2"
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="cursor-grab touch-none shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-50"
        disabled={disabled}
        aria-label="Drag to reorder"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <Input
        placeholder="Name"
        value={row.name}
        onChange={(e) => onUpdate(e.target.value)}
        className="flex-1"
        disabled={disabled}
      />
      <Select value={row.fieldType} onValueChange={onFieldTypeChange} disabled={disabled}>
        <SelectTrigger className="w-[120px]">
          <SelectValue placeholder="Type" />
        </SelectTrigger>
        <SelectContent>
          {FIELD_TYPES.map((t) => (
            <SelectItem key={t.value} value={t.value}>
              {t.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8 shrink-0 text-destructive hover:text-destructive"
        onClick={onRemove}
        disabled={disabled || !canRemove}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

interface CredentialTypeFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (typeId: string) => void;
}

export function CredentialTypeFormDialog({ open, onOpenChange, onSuccess }: CredentialTypeFormDialogProps) {
  const createType = useCreateCredentialType();
  const [name, setName] = useState("");
  const [columns, setColumns] = useState<ColumnRow[]>([createEmptyRow()]);
  const [errors, setErrors] = useState<{ name?: string; columns?: string }>({});

  const resetForm = () => {
    setName("");
    setColumns([createEmptyRow()]);
    setErrors({});
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) resetForm();
    onOpenChange(next);
  };

  const addColumn = () => {
    setColumns((prev) => [...prev, createEmptyRow()]);
  };

  const removeColumn = (id: string) => {
    setColumns((prev) => {
      const next = prev.filter((r) => r.id !== id);
      return next.length > 0 ? next : [createEmptyRow()];
    });
  };

  const updateColumn = (id: string, updates: Partial<ColumnRow>) => {
    setColumns((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...updates } : r))
    );
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = columns.findIndex((r) => r.id === active.id);
    const newIndex = columns.findIndex((r) => r.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    setColumns((prev) => arrayMove(prev, oldIndex, newIndex));
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: { name?: string; columns?: string } = {};

    const trimmedName = name.trim();
    if (!trimmedName) {
      newErrors.name = "Type name is required";
    }

    const validColumns = columns
      .map((r) => ({ ...r, name: r.name.trim() }))
      .filter((r) => r.name);
    if (validColumns.length === 0) {
      newErrors.columns = "Add at least one column";
    }

    setErrors(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    try {
      const type = await createType.mutateAsync({
        name: trimmedName,
        columns: validColumns.map((r, i) => ({
          columnName: r.name,
          columnKey: r.fieldType === "password" ? "password" : "custom",
          columnType: r.fieldType,
          position: i,
          isPasswordColumn: r.fieldType === "password",
        })),
      });
      handleOpenChange(false);
      onSuccess?.(type.id);
    } catch {
      // Error handled by mutation
    }
  };

  const isLoading = createType.isPending;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add Credential Type</DialogTitle>
          <DialogDescription>
            Create a custom credential type with its own columns. You can add credentials to this type once created.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="type-name">Type Name *</Label>
            <Input
              id="type-name"
              placeholder="e.g. Vendor Portal, Bank Account"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={errors.name ? "border-destructive" : ""}
              disabled={isLoading}
            />
            {errors.name && <p className="text-sm text-destructive">{errors.name}</p>}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Columns *</Label>
              <Button type="button" variant="ghost" size="sm" onClick={addColumn} disabled={isLoading}>
                <Plus className="mr-1 h-4 w-4" />
                Add column
              </Button>
            </div>
            {errors.columns && <p className="text-sm text-destructive">{errors.columns}</p>}
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={columns.map((c) => c.id)}>
                <div className="space-y-2 rounded-md border p-3">
                  {columns.map((row) => (
                    <SortableColumnRow
                      key={row.id}
                      row={row}
                      onUpdate={(name) => updateColumn(row.id, { name })}
                      onRemove={() => removeColumn(row.id)}
                      onFieldTypeChange={(v) => updateColumn(row.id, { fieldType: v })}
                      disabled={isLoading}
                      canRemove={columns.length > 1}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={isLoading}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading || !name.trim()}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create Type
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
