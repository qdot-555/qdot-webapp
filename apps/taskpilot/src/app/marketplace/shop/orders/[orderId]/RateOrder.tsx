"use client";

import { useState } from "react";
import { PencilLine, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { StarsDisplay, StarsInput } from "../../Stars";
import type { Order, OrderLine } from "../../orders";
import { ratingFor } from "../../ratings";
import { removeRating, saveRating, useRatings } from "../../ratings-store";

/** What each score means in words, so a star has the same sense for everyone. */
const WORDS = ["", "Poor", "Not great", "It's fine", "Good", "Excellent"];

/**
 * One line of the order, with the buyer's stars for it.
 *
 * The stars go on immediately — a rating is one click, and asking someone to press
 * Save after clicking a star is a good way to lose the rating. The review is the
 * part with a button, because a half-typed sentence should not be published on its
 * own.
 */
function RateLine({ line, orderId }: { line: OrderLine; orderId: string }) {
  const ratings = useRatings();
  const mine = ratingFor(ratings, line.itemId, orderId);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");

  function setStars(stars: number) {
    if (stars === 0) {
      if (removeRating(line.itemId, orderId)) toast.success("Rating removed");
      setWriting(false);
      return;
    }
    if (
      saveRating({
        itemId: line.itemId,
        orderId,
        stars,
        review: mine?.review ?? "",
      })
    ) {
      toast.success(`Rated ${line.item} ${stars} out of 5`);
    }
  }

  function saveReview() {
    if (!mine) return;
    if (saveRating({ ...mine, review: draft.trim() })) {
      setWriting(false);
      toast.success(draft.trim() ? "Review saved" : "Review removed");
    }
  }

  return (
    <li className="px-4 py-4">
      <p className="text-sm font-semibold">{line.item}</p>

      <div className="mt-2 flex flex-wrap items-center gap-3">
        <StarsInput
          value={mine?.stars ?? 0}
          onChange={setStars}
          itemName={line.item}
        />
        {mine ? (
          <span className="text-sm font-medium text-muted-foreground">
            {WORDS[mine.stars]}
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">
            Tap a star to rate it
          </span>
        )}
      </div>

      {/* The review only becomes available once there are stars: a paragraph with
          no score is not a rating, and it is the score that makes it countable. */}
      {mine && !writing && (
        <div className="mt-2">
          {mine.review && (
            <p className="rounded-lg border bg-muted/20 p-3 text-sm leading-relaxed">
              {mine.review}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 text-primary"
              onClick={() => {
                setDraft(mine.review);
                setWriting(true);
              }}
            >
              <PencilLine className="h-3.5 w-3.5" aria-hidden />
              {mine.review ? "Edit your review" : "Write a review"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 text-muted-foreground hover:text-destructive"
              onClick={() => setStars(0)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              Remove rating
            </Button>
          </div>
        </div>
      )}

      {mine && writing && (
        <div className="mt-2 space-y-2">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            maxLength={1000}
            placeholder={`What was ${line.item} like? Anything another buyer would want to know.`}
            aria-label={`Your review of ${line.item}`}
          />
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" onClick={saveReview}>
              Save review
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setWriting(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * Rate what you bought.
 *
 * Only ever shown on an order, because on this shop an order is what earns the
 * right to rate: every star anywhere in the catalogue was put there by someone who
 * had bought the thing. Nothing is seeded and nothing is averaged out of nowhere,
 * so an item nobody has rated shows no stars at all.
 */
export default function RateOrder({ order }: { order: Order }) {
  return (
    <section className="mt-4 overflow-hidden rounded-xl border bg-card shadow-elevation-1">
      <div className="border-b bg-muted/30 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <Star className="h-4 w-4 text-amber-500" aria-hidden />
          Rate what you bought
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Your rating shows on the item for other buyers. You can change or remove
          it whenever you like.
        </p>
      </div>
      <ul className="divide-y">
        {order.lines.map((line) => (
          <RateLine key={line.itemId} line={line} orderId={order.id} />
        ))}
      </ul>
    </section>
  );
}

/** The stars beside an order in a list, when the buyer has left any. */
export function OrderRatingGlance({ order }: { order: Order }) {
  const ratings = useRatings();
  const mine = order.lines
    .map((line) => ratingFor(ratings, line.itemId, order.id))
    .filter((rating) => rating !== undefined);
  if (mine.length === 0) return null;
  const average =
    mine.reduce((sum, rating) => sum + rating.stars, 0) / mine.length;
  return (
    <span className="inline-flex items-center gap-1.5">
      <StarsDisplay value={average} />
      <span className="text-xs text-muted-foreground">
        {mine.length === 1 ? "you rated this" : `you rated ${mine.length} items`}
      </span>
    </span>
  );
}
