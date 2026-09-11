"use client";

import { cn } from "@/lib/utils";
import { useTranslate } from "./locale-store";
import { ratingSummary } from "./ratings";
import { useRatings } from "./ratings-store";
import { StarsDisplay } from "./Stars";

/**
 * An item's rating, where a shop puts it: under the name, above the price.
 *
 * Renders nothing at all when nobody has rated the item. That is the whole point
 * of this component — a card with no stars is telling the truth about an item no
 * buyer has been back to rate, whereas an empty five-star row or a "0.0" would be
 * reading as a bad review of something nobody has reviewed. Every star that does
 * show was typed by someone who had ordered the thing.
 */
export default function ItemRating({
  itemId,
  size = "sm",
  className,
}: {
  itemId: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const t = useTranslate();
  const summary = ratingSummary(useRatings(), itemId);
  if (!summary) return null;

  return (
    <p className={cn("flex items-center gap-1.5", className)}>
      <StarsDisplay value={summary.average} size={size} />
      <span className="text-xs font-medium text-muted-foreground tabular-nums">
        {summary.average.toFixed(1)}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {t(summary.count === 1 ? "ratingCount" : "ratingsCount", {
          count: summary.count,
        })}
      </span>
    </p>
  );
}
