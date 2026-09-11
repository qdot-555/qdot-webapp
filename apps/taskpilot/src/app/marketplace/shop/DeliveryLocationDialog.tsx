"use client";

import { useState } from "react";
import { LocateFixed, MapPin } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { lookupPincode, locateAddress } from "./checkout/geo";
import { isPincode, type DeliveryLocation } from "./delivery-location";
import { useTranslate } from "./locale-store";
import { setDeliveryLocation } from "./location-store";

interface DeliveryLocationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The location already set, so the box opens on it rather than empty. */
  current: DeliveryLocation | null;
}

/**
 * "Where should orders go?" — the box behind the location in the bar.
 *
 * Two ways in, both of them real. Six digits are looked up in India Post's own
 * PIN directory, which is where the city and state come from; the button asks the
 * browser for the device's position and turns it into a place the same way the
 * checkout does. Nothing is guessed: a PIN that does not resolve is refused
 * rather than saved as a bare number the checkout would then argue with.
 */
export default function DeliveryLocationDialog({
  open,
  onOpenChange,
  current,
}: DeliveryLocationDialogProps) {
  const t = useTranslate();
  const [pincode, setPincode] = useState(current?.pincode ?? "");
  const [busy, setBusy] = useState<"pin" | "gps" | null>(null);

  function save(location: DeliveryLocation) {
    if (!setDeliveryLocation(location)) return;
    toast.success(`${location.city} ${location.pincode}`);
    onOpenChange(false);
  }

  async function applyPincode() {
    const pin = pincode.trim();
    if (!isPincode(pin)) {
      toast.error("Enter a 6-digit PIN code");
      return;
    }
    setBusy("pin");
    try {
      const place = await lookupPincode(pin);
      if (!place) {
        toast.error("We could not find that PIN code");
        return;
      }
      save({ pincode: place.pincode, city: place.city, state: place.state });
    } finally {
      setBusy(null);
    }
  }

  async function useMyLocation() {
    setBusy("gps");
    try {
      const found = await locateAddress();
      if (!found.pincode || !found.city) {
        toast.error("We could not work out your PIN code — type it instead");
        return;
      }
      setPincode(found.pincode);
      save({
        pincode: found.pincode,
        city: found.city,
        state: found.state ?? "",
      });
    } catch (error) {
      // The browser's own refusal, said the way it happened.
      toast.error(
        error instanceof Error ? error.message : "Could not find your location"
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-primary" aria-hidden />
            {t("deliveryLocation")}
          </DialogTitle>
          <DialogDescription>{t("whereTo")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Button
            type="button"
            variant="outline"
            className="w-full gap-2"
            onClick={useMyLocation}
            disabled={busy !== null}
          >
            {busy === "gps" ? (
              <LoadingSpinner size="sm" />
            ) : (
              <LocateFixed className="h-4 w-4" aria-hidden />
            )}
            {busy === "gps" ? t("locating") : t("useMyLocation")}
          </Button>

          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>

          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void applyPincode();
            }}
          >
            <div className="flex-1">
              <label
                htmlFor="delivery-pincode"
                className="mb-1 block text-xs font-medium"
              >
                {t("pincode")}
              </label>
              <Input
                id="delivery-pincode"
                value={pincode}
                // Six digits, so the numeric keypad is the right one on a phone.
                inputMode="numeric"
                maxLength={6}
                placeholder="560068"
                onChange={(event) =>
                  setPincode(event.target.value.replace(/[^0-9]/g, ""))
                }
              />
            </div>
            <Button type="submit" className="gap-1.5" disabled={busy !== null}>
              {busy === "pin" && <LoadingSpinner size="sm" />}
              {t("apply")}
            </Button>
          </form>

          {current && (
            <p className="text-xs text-muted-foreground">
              {t("deliveringTo")} {current.city} {current.pincode}
              {current.state ? `, ${current.state}` : ""}
            </p>
          )}
        </div>

        <DialogFooter className="sm:justify-start">
          <p className="text-xs text-muted-foreground">
            {/* Said plainly, because a shop asking for a location owes the
                buyer this: it is only used to fill the checkout in. */}
            Used to fill your delivery address in at checkout. Nothing is shared
            with anyone else.
          </p>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
