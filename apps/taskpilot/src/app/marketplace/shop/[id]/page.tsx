import type { Metadata } from "next";
import { itemIdFromParam } from "../recommendations";
import ProductClient from "./ProductClient";

export const metadata: Metadata = {
  // The item's name is only known in the browser, so the tab says what the page
  // is rather than which item it is.
  title: "Item · Shop · TaskPilot",
};

/**
 * One item, addressed by its id.
 *
 * The id being in the URL is the point: the address is stable, so it can be sent
 * to someone. Which item it names is resolved in the browser, where the
 * catalogue is kept.
 */
export default async function ShopItemPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProductClient id={itemIdFromParam(id)} />;
}
