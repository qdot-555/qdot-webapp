import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getOrgContext, getUserContext } from "@/lib/auth";
import { FileExplorerClient } from "@/components/files/FileExplorerClient";
import { ListPageSkeleton } from "@/components/loading";
import { isValidFyKey } from "@/lib/fy/indian";

export default async function FilesCustomerFyPage({
  params,
}: {
  params: Promise<{ customerId: string; fy: string }>;
}) {
  const { customerId, fy } = await params;
  if (!isValidFyKey(fy)) redirect(`/files/customers/${customerId}`);

  const [user, org] = await Promise.all([getUserContext(), getOrgContext()]);
  const orgId = org?.orgId ?? user?.activeWorkspace?.orgId;
  if (!orgId) redirect("/dashboard");

  return (
    <Suspense fallback={<ListPageSkeleton />}>
      <FileExplorerClient
        orgId={orgId}
        initialCustomerId={customerId}
        initialFyKey={fy}
      />
    </Suspense>
  );
}
