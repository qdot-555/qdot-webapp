import type { Metadata } from "next";
import { itemIdFromParam } from "../../recommendations";
import OrderClient from "./OrderClient";

export const metadata: Metadata = {
  title: "Order · Shop · TaskPilot",
};

/**
 * One order, addressed by its number, so the confirmation survives a reload and
 * can be reopened from "Your orders".
 */
export default async function OrderPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  const { orderId } = await params;
  // Same decoding as an item id: a mangled link should match nothing, not throw.
  return <OrderClient orderId={itemIdFromParam(orderId)} />;
}
