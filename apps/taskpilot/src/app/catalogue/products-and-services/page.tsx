import type { Metadata } from "next";
import { goodsServicesPermissions } from "@/lib/marketplace/access";
import { getGoodsServicesAccessContext } from "@/lib/marketplace/access-server";
import GoodsServicesClient from "./GoodsServicesClient";

export const metadata: Metadata = {
  title: "Products & Services · TaskPilot",
};

export default async function GoodsAndServicesPage() {
  // The layout above already gated the page; this is the same cached lookup,
  // read again for what the header needs to show.
  const access = await getGoodsServicesAccessContext();

  // Being let in and being allowed to change things are different questions; a
  // viewer reads the catalogue, a member edits it, an admin can also delete for
  // good. Worked out on the server so the client is never the one deciding.
  const permissions = access
    ? goodsServicesPermissions({
        role: access.role,
        email: access.email,
        allowedEmails: access.allowedEmails,
      })
    : undefined;

  return (
    <GoodsServicesClient
      canManageAccess={!!access?.canManage && !!access?.orgId}
      allowedEmails={access?.allowedEmails ?? []}
      permissions={permissions}
    />
  );
}
