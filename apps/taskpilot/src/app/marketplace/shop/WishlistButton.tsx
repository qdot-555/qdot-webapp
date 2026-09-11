"use client";

import { Heart } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useTranslate } from "./locale-store";
import { isWished, toggleWish, useWishlist } from "./wishlist-store";

/**
 * The heart on an item: keep this for later, or stop keeping it.
 *
 * One control that says what it will do and shows what it has done — filled when
 * the item is saved, outlined when it is not — because a buyer who cannot tell
 * the two apart taps it twice and loses the thing they meant to keep.
 *
 * Saving is not buying, so nothing here touches the cart. The wishlist is the
 * one place a buyer can put something down without deciding on it.
 */
export default function WishlistButton({
  itemId,
  itemName,
  /** On a card it floats over the picture; on a product page it sits in a row. */
  variant = "floating",
  /** Room for words as well as the heart, where a row of buttons has some. */
  withLabel = false,
  className,
}: {
  itemId: string;
  itemName: string;
  variant?: "floating" | "inline";
  withLabel?: boolean;
  className?: string;
}) {
  const t = useTranslate();
  const wished = isWished(useWishlist(), itemId);

  function toggle() {
    const saved = toggleWish(itemId);
    toast.success(
      t(saved ? "savedToWishlist" : "removedFromWishlist", { item: itemName })
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={wished}
      aria-label={t(wished ? "removeFromWishlist" : "addToWishlist", {
        item: itemName,
      })}
      title={t(wished ? "removeFromWishlist" : "addToWishlist", {
        item: itemName,
      })}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-full text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        variant === "floating"
          ? "h-8 w-8 border bg-background/85 shadow-elevation-1 backdrop-blur-sm hover:bg-background"
          : withLabel
            ? "h-9 border px-3.5 hover:bg-accent"
            : "h-9 w-9 border hover:bg-accent",
        wished
          ? "text-destructive hover:text-destructive"
          : "text-muted-foreground hover:text-foreground",
        className
      )}
    >
      <Heart className={cn("h-4 w-4", wished && "fill-current")} aria-hidden />
      {withLabel && <span>{t(wished ? "savedForLater" : "wishlist")}</span>}
    </button>
  );
}
