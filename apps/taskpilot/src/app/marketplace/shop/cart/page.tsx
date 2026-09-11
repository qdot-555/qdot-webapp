import type { Metadata } from "next";
import CartClient from "./CartClient";

export const metadata: Metadata = {
  title: "Cart · Shop · TaskPilot",
};

/**
 * The cart on its own page.
 *
 * A static segment, so it wins over `shop/[id]` and no item can be named "cart"
 * its way onto this address.
 */
export default function CartPage() {
  return <CartClient />;
}
