import type { Metadata } from "next";
import { getGoodsServicesAccessContext } from "@/lib/marketplace/access-server";
import ShopClient from "./ShopClient";

export const metadata: Metadata = {
  title: "Shop · TaskPilot",
};

export default async function ShopPage() {
  // The shop itself is open to everyone signed in — only the link across to the
  // catalogue depends on access, so a buyer is not offered a door that is shut.
  const access = await getGoodsServicesAccessContext();

  return <ShopClient canOpenCatalogue={!!access?.canOpen} />;
}
