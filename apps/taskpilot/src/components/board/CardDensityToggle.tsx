"use client";

import { LayoutList, Rows3 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { CardDensity } from "@/lib/board-card-density";
import { cn } from "@/lib/utils";

/** Compact / Comfortable card toggle, shared by the owner's board and the collaborator's projection. */
export function CardDensityToggle({
  cardDensity,
  onCardDensityChange,
}: {
  readonly cardDensity: CardDensity;
  readonly onCardDensityChange: (density: CardDensity) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Card density"
      className="inline-flex h-9 shrink-0 items-center rounded-lg border border-border bg-muted/40 p-0.5"
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-pressed={cardDensity === "compact"}
            aria-label="Compact cards"
            onClick={() => onCardDensityChange("compact")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all",
              cardDensity === "compact"
                ? "bg-background text-foreground shadow-sm ring-1 ring-border/60"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Rows3 className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:inline">Compact</span>
          </button>
        </TooltipTrigger>
        <TooltipContent>Compact cards — scan more tasks</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-pressed={cardDensity === "expanded"}
            aria-label="Comfortable cards"
            onClick={() => onCardDensityChange("expanded")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all",
              cardDensity === "expanded"
                ? "bg-background text-foreground shadow-sm ring-1 ring-border/60"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <LayoutList className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:inline">Comfortable</span>
          </button>
        </TooltipTrigger>
        <TooltipContent>Comfortable cards — show details</TooltipContent>
      </Tooltip>
    </div>
  );
}
