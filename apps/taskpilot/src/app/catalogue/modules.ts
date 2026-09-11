import { Package } from "lucide-react";
import type { AppModule } from "@/lib/app-modules";

/**
 * Where the catalogue itself lives. Exported because the shop links back to it
 * from the other app, and this is the app that owns it.
 */
export const PRODUCTS_AND_SERVICES_HREF = "/catalogue/products-and-services";

/**
 * What lives inside the Catalogue.
 *
 * Products & Services only, on purpose — it is the one screen everything else is
 * built on, since a price, an HSN code and a tax rate all come from an item. The
 * buyer-facing Shop stays in the Marketplace and reads these same items.
 */
export const catalogueModules: AppModule[] = [
  {
    id: "products-and-services",
    name: "Products & Services",
    description:
      "What you sell and what you do — prices, HSN codes and tax on every product, and how each service is delivered.",
    href: PRODUCTS_AND_SERVICES_HREF,
    icon: Package,
  },
];
