"use client";

import Link from "next/link";
import { MessageSquareOff, PackageSearch } from "lucide-react";
import { distribution, ratingSummary, ratingsFor } from "../ratings";
import { useRatings } from "../ratings-store";
import { StarsDisplay } from "../Stars";

/** "12 Sept 2026" — the day a review was written, not the hour. */
function writtenOn(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * What buyers said about this item.
 *
 * The average, the bars, and then the reviews themselves newest first — the same
 * three things every shop shows, for the same reason: the number is the summary and
 * the sentences are the evidence.
 *
 * When there are none it says so and says where ratings come from, rather than
 * drawing an empty five-star row. Nothing in here can exist without an order behind
 * it, so a new item honestly has nothing to show.
 */
export default function ItemReviews({ itemId }: { itemId: string }) {
  const ratings = useRatings();
  const summary = ratingSummary(ratings, itemId);
  const reviews = ratingsFor(ratings, itemId).filter((rating) => rating.review);

  if (!summary) {
    return (
      <section aria-labelledby="ratings-heading" className="mt-7">
        <h2
          id="ratings-heading"
          className="mb-2 text-sm font-semibold tracking-tight"
        >
          Ratings and reviews
        </h2>
        <div className="rounded-xl border border-dashed bg-muted/20 p-6 text-center">
          <MessageSquareOff
            className="mx-auto h-6 w-6 text-muted-foreground opacity-60"
            aria-hidden
          />
          <p className="mt-2 text-sm font-medium">No ratings yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Only buyers who have ordered this can rate it, so there is nothing here
            until someone has. If you have ordered it, rate it from your order.
          </p>
          <Link
            href="/marketplace/shop/orders"
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
          >
            <PackageSearch className="h-4 w-4" aria-hidden />
            Your orders
          </Link>
        </div>
      </section>
    );
  }

  const bars = distribution(ratings, itemId);

  return (
    <section aria-labelledby="ratings-heading" className="mt-7">
      <h2
        id="ratings-heading"
        className="mb-2 text-sm font-semibold tracking-tight"
      >
        Ratings and reviews
      </h2>

      <div className="rounded-xl border bg-card/50 p-4">
        <div className="flex flex-wrap items-start gap-6">
          <div className="shrink-0">
            <p className="font-display slashed-zero text-4xl leading-none font-extrabold tabular-nums">
              {summary.average.toFixed(1)}
            </p>
            <StarsDisplay value={summary.average} size="md" className="mt-1.5" />
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {summary.count} {summary.count === 1 ? "rating" : "ratings"}
            </p>
          </div>

          {/* Five bars, including the empty ones — the shape of the scores is
              part of what the average means. */}
          <ul className="min-w-[12rem] flex-1 space-y-1">
            {bars.map((bar) => (
              <li key={bar.stars} className="flex items-center gap-2 text-xs">
                <span className="w-10 shrink-0 text-muted-foreground tabular-nums">
                  {bar.stars} star
                </span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-amber-500"
                    style={{
                      width: `${(bar.count / summary.count) * 100}%`,
                    }}
                  />
                </span>
                <span className="w-6 shrink-0 text-right text-muted-foreground tabular-nums">
                  {bar.count}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {reviews.length > 0 && (
          <ul className="mt-4 divide-y border-t">
            {reviews.map((review) => (
              <li key={`${review.orderId}-${review.at}`} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <StarsDisplay value={review.stars} />
                  <span className="text-xs text-muted-foreground">
                    on order{" "}
                    <span className="font-medium tabular-nums">
                      {review.orderId}
                    </span>
                    {writtenOn(review.at) ? ` · ${writtenOn(review.at)}` : ""}
                  </span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed">{review.review}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
