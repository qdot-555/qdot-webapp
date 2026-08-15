import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getOrgContext, getUserContext } from "@/lib/auth";
import { FileExplorerClient } from "@/components/files/FileExplorerClient";
import { ListPageSkeleton } from "@/components/loading";

export default async function FilesCustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ customerId: string }>;
  searchParams: Promise<{ workspaceId?: string }>;
}) {
  const { customerId } = await params;
  const sp = await searchParams;
  const [user, org] = await Promise.all([getUserContext(), getOrgContext()]);
  const orgId = org?.orgId ?? user?.activeWorkspace?.orgId;
  if (!orgId) redirect("/dashboard");

  const defaultWorkspace =
    sp.workspaceId ??
    (user?.activeWorkspace?.type === "organization" ? user.activeWorkspace.id : undefined);

  if (!sp.workspaceId && defaultWorkspace) {
    redirect(`/files/customers/${customerId}?workspaceId=${defaultWorkspace}`);
  }

  return (
    <Suspense fallback={<ListPageSkeleton />}>
      <FileExplorerClient
        key={`customer-${customerId}`}
        orgId={orgId}
        initialCustomerId={customerId}
      />
    </Suspense>
  );
}
