"use client";

import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface QuantityStepperProps {
  value: number;
  onChange: (next: number) => void;
  /** Item name, so the two buttons read differently for each row. */
  itemName: string;
  /** Below this the stepper stops; the caller removes the line instead. */
  min?: number;
  /** And above this it stops, so a held-down button cannot run away with it. */
  max?: number;
  className?: string;
}

/** Minus / count / plus, used on the shop cards and on the cart lines. */
export default function QuantityStepper({
  value,
  onChange,
  itemName,
  min = 1,
  max = 999,
  className,
}: QuantityStepperProps) {
  return (
    <div
      className={cn(
        "inline-flex items-center rounded-lg border bg-background/70",
        className
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-r-none"
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
        aria-label={`Decrease quantity of ${itemName}`}
      >
        <Minus className="h-3.5 w-3.5" aria-hidden />
      </Button>
      <span
        className="min-w-8 px-1 text-center text-sm font-medium tabular-nums"
        aria-label={`Quantity of ${itemName}`}
      >
        {value}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-l-none"
        onClick={() => onChange(Math.min(value + 1, max))}
        disabled={value >= max}
        aria-label={`Increase quantity of ${itemName}`}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden />
      </Button>
    </div>
  );
}
