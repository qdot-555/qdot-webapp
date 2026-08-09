import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getOrgContext, getUserContext } from "@/lib/auth";
import { FileExplorerClient } from "@/components/files/FileExplorerClient";
import { ListPageSkeleton } from "@/components/loading";

export default async function FilesCustomerPage({
  params,
}: {
  params: Promise<{ customerId: string }>;
}) {
  const { customerId } = await params;
  const [user, org] = await Promise.all([getUserContext(), getOrgContext()]);
  const orgId = org?.orgId ?? user?.activeWorkspace?.orgId;
  if (!orgId) redirect("/dashboard");

  return (
    <Suspense fallback={<ListPageSkeleton />}>
      <FileExplorerClient orgId={orgId} initialCustomerId={customerId} />
    </Suspense>
  );
}
