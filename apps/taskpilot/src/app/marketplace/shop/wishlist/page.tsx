import type { Metadata } from "next";
import WishlistClient from "./WishlistClient";

export const metadata: Metadata = {
  title: "Wishlist · Shop · TaskPilot",
};

/**
 * What a buyer saved for later, on its own page.
 *
 * A static segment, so it wins over `shop/[id]` and no item can be named
 * "wishlist" its way onto this address.
 */
export default function WishlistPage() {
  return <WishlistClient />;
}
