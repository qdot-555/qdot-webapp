import type { Metadata } from "next";
import OrdersClient from "./OrdersClient";

export const metadata: Metadata = {
  title: "Your orders · Shop · TaskPilot",
};

export default function OrdersPage() {
  return <OrdersClient />;
}
