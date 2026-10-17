"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  BROWSER_PUSH_CATEGORIES,
  BROWSER_PUSH_CATEGORY_LABELS,
  type BrowserPushCategory,
} from "@/lib/notifications/categories";
import { cn } from "@/lib/utils";

type Prefs = Record<BrowserPushCategory, boolean>;

export function BrowserPushCategoryToggles({
  value,
  onChange,
  disabled,
  className,
}: {
  value: Prefs;
  onChange: (next: Prefs) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <ul className={cn("space-y-2", className)}>
      {BROWSER_PUSH_CATEGORIES.map((key) => {
        const meta = BROWSER_PUSH_CATEGORY_LABELS[key];
        const id = `push-cat-${key}`;
        return (
          <li key={key}>
            <Label
              htmlFor={id}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-lg border border-border/70 px-3 py-2.5",
                "hover:bg-accent/40 has-[[data-state=checked]]:border-primary/40 has-[[data-state=checked]]:bg-primary/[0.04]",
                disabled && "pointer-events-none opacity-60"
              )}
            >
              <Checkbox
                id={id}
                checked={value[key]}
                disabled={disabled}
                onCheckedChange={(checked) => {
                  onChange({ ...value, [key]: checked === true });
                }}
                className="mt-0.5"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{meta.label}</span>
                <span className="block text-xs text-muted-foreground">
                  {meta.description}
                </span>
              </span>
            </Label>
          </li>
        );
      })}
    </ul>
  );
}
