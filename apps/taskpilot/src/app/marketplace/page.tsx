import { redirect } from "next/navigation";

/**
 * The Marketplace is the shop.
 *
 * It used to open a hub listing what was inside it, but the catalogue moved out
 * to its own app and the shop is all that is left — so a hub with one card on it
 * was a click charged for nothing. The route stays as a redirect, since it is
 * what older links and bookmarks point at.
 */
export default function MarketplacePage() {
  redirect("/marketplace/shop");
}
