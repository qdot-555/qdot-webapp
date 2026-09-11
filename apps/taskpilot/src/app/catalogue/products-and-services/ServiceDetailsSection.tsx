"use client";

import type { UseFormReturn } from "react-hook-form";
import { Clock, MapPin } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { GoodsServiceFormValues } from "@/lib/validations/goods-service";
import { SectionHeading } from "./form-fields";
import {
  formatServiceDuration,
  SERVICE_LOCATIONS,
  type ServiceLocation,
} from "./service-details";

/**
 * What a buyer needs to know about a service, asked of the seller.
 *
 * Products do not get this section — a shelf answers it for them. A service has
 * to say how long it takes, where it happens and what the price covers, which is
 * the difference between a listing someone books and one they scroll past.
 *
 * Every field is optional and shown open rather than hidden behind a toggle,
 * because these are the questions a buyer asks first, not extras.
 */
export default function ServiceDetailsSection({
  form,
}: {
  form: UseFormReturn<GoodsServiceFormValues>;
}) {
  const {
    register,
    setValue,
    watch,
    formState: { errors },
  } = form;

  const duration = watch("serviceDuration");
  const location = watch("serviceLocation");
  const readableDuration = formatServiceDuration(duration);

  return (
    <div className="space-y-2">
      <SectionHeading hint="Services only">Service Details</SectionHeading>
      <section className="grid gap-4 rounded-xl border bg-card p-4 shadow-elevation-1 sm:grid-cols-2 sm:p-5">
        {/* How long ---------------------------------------------------------- */}
        <div className="space-y-2">
          <Label htmlFor="serviceDuration" className="gap-1.5">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            How long it takes
          </Label>
          <div className="flex items-center rounded-md border shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
            <Input
              id="serviceDuration"
              inputMode="numeric"
              placeholder="eg. 60"
              className="border-0 shadow-none focus-visible:ring-0"
              {...register("serviceDuration")}
            />
            <span className="shrink-0 border-l bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
              minutes
            </span>
          </div>
          {/* Read back in the buyer's words, so 90 is not mistaken for 90 hours. */}
          <p className="text-xs leading-relaxed text-muted-foreground">
            {readableDuration
              ? `Buyers will see “${readableDuration}”.`
              : "Left blank, the shop simply does not mention a duration."}
          </p>
          {errors.serviceDuration && (
            <p className="text-sm text-destructive">
              {errors.serviceDuration.message}
            </p>
          )}
        </div>

        {/* Where ------------------------------------------------------------- */}
        <div className="space-y-2">
          <Label className="gap-1.5" id="serviceLocation-label">
            <MapPin className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
            Where it happens
          </Label>
          {/* Three plain choices rather than a select: they all fit, and one tap
              beats a tap plus a scroll. None is picked to begin with — a
              warranty or a delivery happens nowhere in particular, and a default
              would have the shop say someone is coming to the buyer's house. */}
          <div
            role="radiogroup"
            aria-labelledby="serviceLocation-label"
            className="flex flex-wrap gap-2"
          >
            {SERVICE_LOCATIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={location === option.value}
                onClick={() =>
                  setValue("serviceLocation", option.value as ServiceLocation, {
                    shouldDirty: true,
                  })
                }
                className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                  location === option.value
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background hover:bg-muted"
                }`}
              >
                {option.sellerLabel}
              </button>
            ))}
          </div>
          {/* A choice made by mistake has to be undoable, and a radio group on
              its own has no way back to nothing chosen. */}
          {location ? (
            <button
              type="button"
              onClick={() => setValue("serviceLocation", "", { shouldDirty: true })}
              className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Clear
            </button>
          ) : (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Leave it unanswered and the shop does not mention a place.
            </p>
          )}
        </div>

        {/* What's included --------------------------------------------------- */}
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="serviceIncludes">What&apos;s included</Label>
          <Textarea
            id="serviceIncludes"
            rows={4}
            placeholder={"One per line, eg.\nDeep clean of the unit\nGas top-up if needed\nAll tools brought along"}
            {...register("serviceIncludes")}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">
            One per line. The shop shows these as a list, so a buyer knows what
            the price covers before they book.
          </p>
          {errors.serviceIncludes && (
            <p className="text-sm text-destructive">
              {errors.serviceIncludes.message}
            </p>
          )}
        </div>

        {/* Where you travel to ---------------------------------------------- */}
        <div className="space-y-2">
          <Label htmlFor="serviceArea">Areas you cover</Label>
          <Input
            id="serviceArea"
            placeholder="eg. Jayanagar, JP Nagar, 560041"
            {...register("serviceArea")}
          />
          {errors.serviceArea && (
            <p className="text-sm text-destructive">{errors.serviceArea.message}</p>
          )}
        </div>

        {/* When ------------------------------------------------------------- */}
        <div className="space-y-2">
          <Label htmlFor="serviceAvailability">When you take bookings</Label>
          <Input
            id="serviceAvailability"
            placeholder="eg. Mon–Sat, 9am–7pm"
            {...register("serviceAvailability")}
          />
          {errors.serviceAvailability && (
            <p className="text-sm text-destructive">
              {errors.serviceAvailability.message}
            </p>
          )}
        </div>

        {/* Calling it off --------------------------------------------------- */}
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="serviceCancellation">If a booking is called off</Label>
          <Textarea
            id="serviceCancellation"
            rows={2}
            placeholder="eg. Free to cancel up to 4 hours before the slot."
            {...register("serviceCancellation")}
          />
          {errors.serviceCancellation && (
            <p className="text-sm text-destructive">
              {errors.serviceCancellation.message}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
