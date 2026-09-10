import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { profiles } from "@/db/schema";
import { getServerUser } from "@/lib/auth";
import { getGoodsServicesAccessContext } from "@/lib/marketplace/access-server";
import ShopTopBar from "./ShopTopBar";

/**
 * The shop's own chrome, above every page of it — the grid, an item, the cart,
 * the checkout and the orders.
 *
 * In the layout rather than on each page so the location, the language and the
 * cart count are the same wherever a buyer is, and so there is exactly one of
 * each on screen.
 */
export default async function ShopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getServerUser();
  // Only the link across to the catalogue depends on access — the shop itself is
  // open to everyone signed in, so a buyer is not offered a door that is shut.
  const access = await getGoodsServicesAccessContext();

  const profile = user
    ? await db
        .select({ displayName: profiles.displayName })
        .from(profiles)
        .where(eq(profiles.userId, user.id))
        .limit(1)
        .then((rows) => rows[0])
    : undefined;

  return (
    <>
      {/* Its own container, so each page below keeps the width and padding it
          was written with. */}
      <div className="mx-auto w-full max-w-[100rem] px-4 pt-4 sm:px-6">
        <ShopTopBar
          userName={profile?.displayName || user?.email}
          canOpenCatalogue={!!access?.canOpen}
        />
      </div>
      {children}
    </>
  );
}
