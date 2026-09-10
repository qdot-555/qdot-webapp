"use client";

import { Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { MAX_STARS, starsLabel } from "./ratings";

const SIZES = {
  sm: "h-3.5 w-3.5",
  md: "h-4 w-4",
  lg: "h-7 w-7",
} as const;

/**
 * A rating as five stars, filled to the value.
 *
 * The average is drawn to the nearest half so 4.3 does not read as 4 — the
 * half-filled star is a star clipped down the middle, which is how every shop
 * draws one. The number itself is always beside it, because that is the exact
 * figure and the stars are only the shape of it.
 */
export function StarsDisplay({
  value,
  size = "sm",
  className,
}: {
  value: number;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-0.5", className)}
      role="img"
      aria-label={starsLabel(value)}
    >
      {Array.from({ length: MAX_STARS }, (_, index) => {
        const filled = Math.max(0, Math.min(1, value - index));
        return (
          <span key={index} className={cn("relative shrink-0", SIZES[size])}>
            <Star
              className={cn(SIZES[size], "absolute inset-0 text-amber-500/35")}
              aria-hidden
            />
            {filled > 0 && (
              <span
                className="absolute inset-0 overflow-hidden"
                style={{ width: `${filled * 100}%` }}
                aria-hidden
              >
                <Star
                  className={cn(SIZES[size], "fill-amber-500 text-amber-500")}
                />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/**
 * The same five stars, as something to click.
 *
 * Five real buttons rather than a slider or a hover trick: each one says what it
 * would set, a keyboard reaches all of them, and there is no way to end up on 3.7
 * by accident. Clicking the star already chosen clears the rating, which is the
 * only way back out once a star is on.
 */
export function StarsInput({
  value,
  onChange,
  itemName,
  size = "lg",
}: {
  value: number;
  onChange: (stars: number) => void;
  /** Named in each button's label, since a page can be rating several things. */
  itemName: string;
  size?: keyof typeof SIZES;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      {Array.from({ length: MAX_STARS }, (_, index) => {
        const stars = index + 1;
        const on = stars <= value;
        return (
          <button
            key={stars}
            type="button"
            onClick={() => onChange(stars === value ? 0 : stars)}
            aria-pressed={on}
            aria-label={`${stars} ${stars === 1 ? "star" : "stars"} for ${itemName}`}
            className="rounded p-0.5 transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Star
              className={cn(
                SIZES[size],
                on
                  ? "fill-amber-500 text-amber-500"
                  : "text-muted-foreground/50 hover:text-amber-500"
              )}
              aria-hidden
            />
          </button>
        );
      })}
    </span>
  );
}
