import type { Metadata } from "next";
import { BookOpen } from "lucide-react";
import ModuleGrid from "./ModuleGrid";
import { getGoodsServicesAccessContext } from "@/lib/marketplace/access-server";
import { catalogueModules } from "./modules";

export const metadata: Metadata = {
  title: "Catalogue · TaskPilot",
};

export default async function CataloguePage() {
  const access = await getGoodsServicesAccessContext();
  // The same gate as the Marketplace: reaching the catalogue from here does not
  // make it any more open, so a card that could only turn them away is shown
  // locked with who to ask.
  const lockedIds = access && !access.canOpen ? ["products-and-services"] : [];

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="mb-8 rounded-2xl border bg-card/70 p-5 shadow-elevation-1 backdrop-blur-sm sm:p-6">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/20">
            <BookOpen className="h-5 w-5 text-primary" aria-hidden />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Catalogue
            </h1>
            <p className="mt-1 text-sm text-muted-foreground sm:text-base">
              Everything you sell, kept in one place — the items, their HSN codes
              and the tax on each.
            </p>
          </div>
        </div>
      </header>

      <section aria-labelledby="catalogue-modules">
        <h2
          id="catalogue-modules"
          className="mb-3 text-sm font-semibold tracking-tight"
        >
          Inside the Catalogue
        </h2>

        <ModuleGrid
          modules={catalogueModules}
          lockedIds={lockedIds}
          orgName={access?.orgName}
          email={access?.email}
        />
      </section>
    </div>
  );
}
