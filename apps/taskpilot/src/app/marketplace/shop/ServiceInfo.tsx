import { CalendarClock, CircleCheck, Clock, MapPin, Undo2 } from "lucide-react";
import type { GoodsServiceRecord } from "@/lib/validations/goods-service";
import {
  hasServiceDetails,
  serviceDurationLabel,
  serviceIncludesList,
  serviceLocationLabel,
} from "@/app/catalogue/products-and-services/service-details";

/**
 * What the shop says about a service, over and above the price.
 *
 * A product is sold on a picture and an amount. A service is sold on how long it
 * takes, whether someone comes to you and what the price covers — so those get
 * the same standing here that the photo gets on a product.
 *
 * Every line is the seller's own answer from their catalogue. A field they left
 * blank is left out rather than filled in with something plausible.
 */

/** Duration and place, for the line under the title. Nothing on a product. */
export function ServiceChips({ record }: { record: GoodsServiceRecord }) {
  const duration = serviceDurationLabel(record);
  const where = serviceLocationLabel(record);

  if (!duration && !where) return null;

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {duration && (
        <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/60 px-2.5 py-1 text-xs font-semibold">
          <Clock className="h-3.5 w-3.5 text-primary" aria-hidden />
          {duration}
        </span>
      )}
      {where && (
        <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/60 px-2.5 py-1 text-xs font-semibold">
          <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden />
          {where}
        </span>
      )}
    </div>
  );
}

/**
 * The rest of it: what the price covers, when it can be booked, where the seller
 * travels to, and what happens if the buyer calls it off.
 */
export function ServiceBrief({ record }: { record: GoodsServiceRecord }) {
  if (!hasServiceDetails(record)) return null;

  const includes = serviceIncludesList(record.serviceIncludes);
  const availability = record.serviceAvailability?.trim();
  const area = record.serviceArea?.trim();
  const cancellation = record.serviceCancellation?.trim();

  // The chips above the price already carry these two, so a section holding only
  // those would repeat itself.
  if (!includes.length && !availability && !area && !cancellation) return null;

  return (
    <section aria-labelledby="service-brief-heading" className="mt-7">
      <h2
        id="service-brief-heading"
        className="mb-2 text-sm font-semibold tracking-tight"
      >
        What this service includes
      </h2>

      <div className="space-y-4 rounded-xl border bg-card/50 p-4">
        {includes.length > 0 && (
          <ul className="space-y-1.5">
            {includes.map((line) => (
              <li key={line} className="flex gap-2 text-sm leading-relaxed">
                <CircleCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden
                />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        )}

        {(availability || area) && (
          <dl className="grid gap-3 sm:grid-cols-2">
            {availability && (
              <div className="flex gap-2">
                <CalendarClock
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">
                    Bookings taken
                  </dt>
                  <dd className="text-sm font-medium">{availability}</dd>
                </div>
              </div>
            )}
            {area && (
              <div className="flex gap-2">
                <MapPin
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <div>
                  <dt className="text-xs font-medium text-muted-foreground">
                    Areas covered
                  </dt>
                  <dd className="text-sm font-medium">{area}</dd>
                </div>
              </div>
            )}
          </dl>
        )}

        {cancellation && (
          <p className="flex gap-2 border-t pt-3 text-sm leading-relaxed text-muted-foreground">
            <Undo2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{cancellation}</span>
          </p>
        )}
      </div>
    </section>
  );
}
