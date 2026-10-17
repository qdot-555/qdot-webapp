"use client";

import { useMemo, useState } from "react";

import { Eye, Package } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { GoodsServicesPermissions } from "@/lib/marketplace/access";
import { isBuyable } from "@/app/marketplace/shop/cart-math";
import AccessDialog from "./AccessDialog";
import { PermissionsProvider } from "./permissions";
import CategoriesTab from "./CategoriesTab";
import DeletedTab from "./DeletedTab";
import GroupsTab from "./GroupsTab";
import ItemsTab from "./ItemsTab";
import PriceListsTab from "./PriceListsTab";
import LegacyImportBanner from "./LegacyImportBanner";
import {
  dismissLegacyCollections,
  importLegacyCollections,
  useCategories,
  useGroups,
  useLegacyCollectionsOffer,
  usePriceLists,
  type LegacyCollectionsOffer,
} from "./collections-store";
import { useDeletedItems, useItems } from "./items-store";

/** "2 categories and 1 price list are saved only in this browser. Import them into Acme?" */
function legacyCollectionsMessage(offer: LegacyCollectionsOffer) {
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const parts = [
    offer.lists.category.length ? count(offer.lists.category.length, "category", "categories") : "",
    offer.lists.group.length ? count(offer.lists.group.length, "group", "groups") : "",
    offer.lists.price_list.length ? count(offer.lists.price_list.length, "price list", "price lists") : "",
  ].filter(Boolean);
  const listed = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `${listed} ${offer.count === 1 ? "is" : "are"} saved only in this browser. Import ${
    offer.count === 1 ? "it" : "them"
  } into ${offer.workspaceName || "this workspace"}?`;
}

interface GoodsServicesClientProps {
  /** Owner or admin in an organization: they hand out access to this page. */
  canManageAccess?: boolean;
  /** Addresses already allowed, so the button carries a count on first paint. */
  allowedEmails?: string[];
  /**
   * What this account may do in here, as the server worked it out. Left out
   * means full rights, which is what a personal workspace has.
   */
  permissions?: Partial<GoodsServicesPermissions>;
}

/**
 * Products & Services: the catalogue and the four lists that go with it, one tab
 * each, the way the reference lays them out.
 *
 * Everything is held in the two catalogue stores, so each tab reads its own
 * store rather than being handed rows — nothing here has to be threaded through
 * as props.
 */
export default function GoodsServicesClient({
  canManageAccess = false,
  allowedEmails = [],
  permissions,
}: GoodsServicesClientProps = {}) {
  const readOnly = permissions?.edit === false;
  const records = useItems();
  const deleted = useDeletedItems();
  const declaredCategories = useCategories();
  const groups = useGroups();
  const priceLists = usePriceLists();
  const legacyCollections = useLegacyCollectionsOffer();
  const [tab, setTab] = useState("items");

  /**
   * Categories in use plus the ones added in the Categories tab, which is what
   * the item form suggests and what the tab's count is of.
   */
  const categoryNames = useMemo(() => {
    const inUse = records
      .map((r) => r.category?.trim())
      .filter((c): c is string => !!c);
    const names = new Set([
      ...declaredCategories.map((c) => c.name.trim()).filter(Boolean),
      ...inUse,
    ]);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [records, declaredCategories]);

  // Header summary, so the count is visible without reading the pager.
  const serviceCount = records.filter((r) => r.type === "service").length;
  // How many of these a buyer can actually see. Only mentioned once something is
  // promoted, since "0 in shop" on a fresh catalogue reads as a fault.
  const promotedCount = records.filter(isBuyable).length;
  const productCount = records.length - serviceCount;
  const summary = [
    `${records.length} item${records.length === 1 ? "" : "s"}`,
    `${productCount} product${productCount === 1 ? "" : "s"}`,
    `${serviceCount} service${serviceCount === 1 ? "" : "s"}`,
    ...(promotedCount > 0 ? [`${promotedCount} in shop`] : []),
  ];

  const tabs = [
    { value: "items", label: "Items", count: records.length },
    { value: "categories", label: "Categories", count: categoryNames.length },
    { value: "groups", label: "Groups", count: groups.length },
    { value: "price-lists", label: "Price Lists", count: priceLists.length },
    { value: "deleted", label: "Deleted", count: deleted.length },
  ];

  return (
    <div className="w-full">
      <div className="mx-auto max-w-6xl space-y-5 p-6">
        {/* Header ------------------------------------------------------- */}
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-primary to-chart-3 text-primary-foreground shadow-elevation-2">
            <Package className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <h1 className="font-display text-[2rem] leading-none font-extrabold tracking-[-0.03em] text-balance">
              Products &amp; Services
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground tabular-nums">
              {records.length === 0
                ? "Your catalogue of products and services"
                : summary.join(" · ")}
            </p>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {/* Said plainly rather than leaving someone to wonder why the buttons
                they expected are missing. */}
            {readOnly && (
              <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/60 px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                <Eye className="h-3.5 w-3.5" aria-hidden />
                View only
              </span>
            )}

            {/* Only an owner or admin sees this; it is how they let someone else
                in without handing over the whole workspace. */}
            {canManageAccess && <AccessDialog initialEmails={allowedEmails} />}
          </div>
        </div>

        {/* Categories, groups and price lists an earlier version kept in this
            browser. The items have their own offer, on the Items tab. */}
        {!readOnly && legacyCollections && (
          <LegacyImportBanner
            message={legacyCollectionsMessage(legacyCollections)}
            onImport={importLegacyCollections}
            onDismiss={dismissLegacyCollections}
          />
        )}

        {/* Tabs --------------------------------------------------------- */}
        <Tabs value={tab} onValueChange={setTab} className="gap-5">
          {/* Scrolls rather than wraps on a narrow screen, so the row of tabs
              stays one row and the page below it does not shift about. */}
          <TabsList className="h-auto w-full justify-start gap-1 overflow-x-auto rounded-xl p-1">
            {tabs.map((entry) => (
              <TabsTrigger key={entry.value} value={entry.value} className="px-3 py-2">
                {entry.label}
                {entry.count > 0 && (
                  <span className="ml-1.5 rounded-full bg-foreground/10 px-1.5 text-xs font-semibold tabular-nums">
                    {entry.count}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>

          {/* Every tab asks the same question of the same answer, so it is put
              here once rather than passed down five times. */}
          <PermissionsProvider permissions={permissions}>
            <TabsContent value="items">
              <ItemsTab categoryOptions={categoryNames} />
            </TabsContent>
            <TabsContent value="categories">
              <CategoriesTab />
            </TabsContent>
            <TabsContent value="groups">
              <GroupsTab />
            </TabsContent>
            <TabsContent value="price-lists">
              <PriceListsTab />
            </TabsContent>
            <TabsContent value="deleted">
              <DeletedTab />
            </TabsContent>
          </PermissionsProvider>
        </Tabs>
      </div>
    </div>
  );
}
