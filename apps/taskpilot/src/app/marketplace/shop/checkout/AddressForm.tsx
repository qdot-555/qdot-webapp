"use client";

import { useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { cn } from "@/lib/utils";
import {
  addressErrors,
  digitsOnly,
  EMPTY_ADDRESS,
  INDIAN_STATES,
  normalizePhone,
  type AddressDraft,
  type AddressField,
} from "./address";
import { locateAddress, lookupPincode } from "./geo";

interface AddressFormProps {
  /** An address being edited; omitted for a new one. */
  initial?: AddressDraft;
  onSave: (draft: AddressDraft) => void;
  onCancel?: () => void;
  /** Wording on the primary button, which differs between the two callers. */
  saveLabel?: string;
}

/** Label, control and the one thing wrong with it, in the local house style. */
function Field({
  id,
  label,
  error,
  hint,
  className,
  children,
}: {
  id: string;
  label: React.ReactNode;
  error?: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-semibold text-muted-foreground"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

/**
 * Where the order goes.
 *
 * Ordered the way a courier form is ordered, and shortened wherever something can
 * be looked up instead of typed: the PIN code fills the city and the state, and
 * "Use my current location" fills most of the rest. Both are optional — every
 * field can still be typed, and a failed lookup only says so and leaves the form
 * alone.
 *
 * Errors appear once, on the first attempt to save, rather than while a field is
 * still being filled in.
 */
export default function AddressForm({
  initial,
  onSave,
  onCancel,
  saveLabel = "Save and deliver here",
}: AddressFormProps) {
  const [draft, setDraft] = useState<AddressDraft>(initial ?? EMPTY_ADDRESS);
  const [showErrors, setShowErrors] = useState(false);
  /** Localities in the typed PIN, offered to the area field. */
  const [areas, setAreas] = useState<string[]>([]);
  const [locating, setLocating] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);

  /**
   * The PIN whose lookup we still care about. Two quick edits can leave an older
   * request in flight, and its answer must not overwrite the newer one.
   */
  const wantedPin = useRef("");

  const errors = addressErrors(draft);
  const errorFor = (field: AddressField) =>
    showErrors ? errors[field] : undefined;

  function set<K extends AddressField>(field: K, value: AddressDraft[K]) {
    setDraft((current) => {
      const next = { ...current };
      next[field] = value;
      return next;
    });
  }

  /** Six digits are enough to know the city and state, so we go and get them. */
  async function onPincode(value: string) {
    const pin = digitsOnly(value).slice(0, 6);
    set("pincode", pin);
    wantedPin.current = pin;

    if (pin.length < 6) {
      setAreas([]);
      return;
    }

    setPinBusy(true);
    const place = await lookupPincode(pin);
    if (wantedPin.current !== pin) return;
    setPinBusy(false);

    if (!place) {
      // Not knowing a PIN is not a reason to block the order; India Post misses
      // some, and the buyer can type the city themselves.
      setAreas([]);
      return;
    }
    setAreas(place.areas);
    setDraft((current) => ({ ...current, city: place.city, state: place.state }));
  }

  async function useMyLocation() {
    setLocating(true);
    try {
      const found = await locateAddress();
      if (Object.keys(found).length === 0) {
        toast.error("Could not work out your address — please type it in");
        return;
      }
      // Only what came back is filled, so anything already typed survives.
      setDraft((current) => ({ ...current, ...found }));
      if (found.pincode) wantedPin.current = found.pincode;
      toast.success("Filled in from your location — check it before saving");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not get your location"
      );
    } finally {
      setLocating(false);
    }
  }

  function submit() {
    if (Object.keys(addressErrors(draft)).length > 0) {
      setShowErrors(true);
      return;
    }
    // Saved as it will be dialled, not as it was pasted.
    onSave({ ...draft, phone: normalizePhone(draft.phone) });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
      className="space-y-4 rounded-xl border bg-muted/20 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Delivery address</h3>
        {/* The browser asks before anything is shared, and nothing here depends
            on it working — it is a shortcut past six fields, not a requirement. */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={useMyLocation}
          disabled={locating}
        >
          {locating ? (
            <LoadingSpinner size="sm" />
          ) : (
            <LocateFixed className="h-4 w-4" aria-hidden />
          )}
          {locating ? "Finding you…" : "Use my current location"}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="address-name" label="Full name" error={errorFor("name")}>
          <Input
            id="address-name"
            value={draft.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="Who is receiving this"
            autoComplete="name"
            maxLength={80}
          />
        </Field>

        <Field
          id="address-phone"
          label="Mobile number"
          error={errorFor("phone")}
          hint="The delivery agent calls this number"
        >
          <Input
            id="address-phone"
            value={draft.phone}
            onChange={(e) => set("phone", normalizePhone(e.target.value))}
            placeholder="10-digit number"
            inputMode="numeric"
            autoComplete="tel-national"
          />
        </Field>

        <Field
          id="address-pincode"
          label="PIN code"
          error={errorFor("pincode")}
          hint={pinBusy ? "Looking up the city…" : "Fills the city and state for you"}
        >
          <Input
            id="address-pincode"
            value={draft.pincode}
            onChange={(e) => onPincode(e.target.value)}
            placeholder="560001"
            inputMode="numeric"
            autoComplete="postal-code"
          />
        </Field>

        <Field id="address-city" label="City or town" error={errorFor("city")}>
          <Input
            id="address-city"
            value={draft.city}
            onChange={(e) => set("city", e.target.value)}
            placeholder="Bengaluru"
            autoComplete="address-level2"
            maxLength={60}
          />
        </Field>

        <Field
          id="address-line1"
          label="Flat, house or building"
          error={errorFor("line1")}
          className="sm:col-span-2"
        >
          <Input
            id="address-line1"
            value={draft.line1}
            onChange={(e) => set("line1", e.target.value)}
            placeholder="Flat 4B, Sunrise Apartments"
            autoComplete="address-line1"
            maxLength={120}
          />
        </Field>

        <Field
          id="address-line2"
          label="Area, street or village"
          error={errorFor("line2")}
          className="sm:col-span-2"
        >
          <Input
            id="address-line2"
            value={draft.line2}
            onChange={(e) => set("line2", e.target.value)}
            placeholder="MG Road"
            autoComplete="address-line2"
            maxLength={120}
            // The PIN's own post offices, so a locality can be picked rather
            // than spelled. Still a plain text field for anything not listed.
            list={areas.length > 0 ? "address-areas" : undefined}
          />
        </Field>
        {areas.length > 0 && (
          <datalist id="address-areas">
            {areas.map((area) => (
              <option key={area} value={area} />
            ))}
          </datalist>
        )}

        <Field
          id="address-landmark"
          label={
            <>
              Landmark <span className="font-normal">(optional)</span>
            </>
          }
        >
          <Input
            id="address-landmark"
            value={draft.landmark}
            onChange={(e) => set("landmark", e.target.value)}
            placeholder="Opposite the bus stand"
            maxLength={80}
          />
        </Field>

        {/* A plain select for thirty-six states: it opens as the native picker on
            a phone, which is the quickest way through a list this long. */}
        <Field id="address-state" label="State" error={errorFor("state")}>
          <select
            id="address-state"
            value={draft.state}
            onChange={(e) => set("state", e.target.value)}
            aria-invalid={errorFor("state") ? true : undefined}
            className={cn(
              "border-input h-9 w-full rounded-md border bg-transparent px-3 py-1 text-base shadow-xs outline-none dark:bg-input/30 md:text-sm",
              "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
              "aria-invalid:border-destructive"
            )}
          >
            <option value="">Choose a state</option>
            {INDIAN_STATES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {/* Home or work changes when a courier will try, so it is worth one tap. */}
      <fieldset>
        <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">
          Address type
        </legend>
        <div className="flex gap-2">
          {(["home", "work"] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => set("kind", kind)}
              aria-pressed={draft.kind === kind}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors",
                draft.kind === kind
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {kind}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <Button type="submit">{saveLabel}</Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
