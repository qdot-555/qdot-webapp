import { redirect } from "next/navigation";
import { AccessDenied } from "@/components/access/AccessDenied";
import { getGoodsServicesAccessContext } from "@/lib/marketplace/access-server";

/**
 * Access gate for the catalogue.
 *
 * The Shop over in the Marketplace stays open to everyone signed in — that is
 * the buyer's side. This is the seller's, so it is limited to the owner, the
 * admins, and the addresses an admin put on the list.
 *
 * The gate is here rather than in the page so it runs on the server before any
 * of the catalogue is sent to the browser.
 */
export default async function GoodsAndServicesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const access = await getGoodsServicesAccessContext();
  if (!access) redirect("/login");

  if (!access.canOpen) {
    return (
      <div className="p-6">
        <AccessDenied
          icon="shield"
          title="You do not have access to Products & Services"
          description={`Access to the catalogue is given per email address. ${
            access.orgName ? `Ask an owner or admin of ${access.orgName}` : "Ask an admin"
          } to add ${access.email}.`}
          hint="They can do it from Catalogue → Products & Services → Manage access."
          primaryAction={{ href: "/catalogue", label: "Back to the catalogue" }}
          secondaryAction={{ href: "/marketplace/shop", label: "Browse the shop" }}
        />
      </div>
    );
  }

  return <>{children}</>;
}
