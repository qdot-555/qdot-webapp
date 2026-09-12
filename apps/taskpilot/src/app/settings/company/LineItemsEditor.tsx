"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Trash2 } from "lucide-react";

type Column<T> = {
  key: keyof T & string;
  label: string;
  placeholder?: string;
  type?: string;
  className?: string;
};

type LineItemsEditorProps<T extends { id: string }> = {
  title: string;
  description?: string;
  items: T[];
  columns: Column<T>[];
  createEmpty: () => T;
  onChange: (items: T[]) => void;
  disabled?: boolean;
};

export function LineItemsEditor<T extends { id: string }>({
  title,
  description,
  items,
  columns,
  createEmpty,
  onChange,
  disabled,
}: LineItemsEditorProps<T>) {
  return (
    <div className="space-y-3 rounded-md border p-3 bg-muted/10">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{title}</p>
          {description ? (
            <p className="text-xs text-muted-foreground">{description}</p>
          ) : null}
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => onChange([...items, createEmpty()])}
        >
          <Plus className="h-3.5 w-3.5 mr-1" />
          Add row
        </Button>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-3 border border-dashed rounded-md">
          No rows yet.
        </p>
      ) : (
        <div className="space-y-3">
          {items.map((item, index) => (
            <div
              key={item.id}
              className="grid gap-2 sm:grid-cols-[1fr_auto] items-end border rounded-md p-3"
            >
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {columns.map((col) => (
                  <div key={col.key} className={col.className ?? "space-y-1"}>
                    <Label className="text-xs">{col.label}</Label>
                    <Input
                      type={col.type ?? "text"}
                      placeholder={col.placeholder}
                      value={String(item[col.key] ?? "")}
                      disabled={disabled}
                      onChange={(e) => {
                        const next = [...items];
                        next[index] = {
                          ...item,
                          [col.key]: e.target.value,
                        };
                        onChange(next);
                      }}
                    />
                  </div>
                ))}
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={disabled}
                onClick={() => onChange(items.filter((r) => r.id !== item.id))}
                aria-label="Remove row"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function newLineId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `line_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}
