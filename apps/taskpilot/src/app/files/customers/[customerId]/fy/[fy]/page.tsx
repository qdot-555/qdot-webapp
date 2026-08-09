import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getOrgContext, getUserContext } from "@/lib/auth";
import { FileExplorerClient } from "@/components/files/FileExplorerClient";
import { ListPageSkeleton } from "@/components/loading";
import { isValidFyKey } from "@/lib/fy/indian";

export default async function FilesCustomerFyPage({
  params,
  searchParams,
}: {
  params: Promise<{ customerId: string; fy: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { customerId, fy } = await params;
  if (!isValidFyKey(fy)) redirect(`/files/customers/${customerId}`);

  const sp = await searchParams;
  const [user, org] = await Promise.all([getUserContext(), getOrgContext()]);
  const orgId = org?.orgId ?? user?.activeWorkspace?.orgId;
  if (!orgId) redirect("/dashboard");

  const workspaceFromQuery =
    typeof sp.workspaceId === "string" ? sp.workspaceId : undefined;
  const defaultWorkspace =
    workspaceFromQuery ??
    (user?.activeWorkspace?.type === "organization" ? user.activeWorkspace.id : undefined);

  if (!workspaceFromQuery && defaultWorkspace) {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(sp)) {
      if (typeof value === "string") qs.set(key, value);
      else if (Array.isArray(value) && value[0]) qs.set(key, value[0]);
    }
    qs.set("workspaceId", defaultWorkspace);
    redirect(`/files/customers/${customerId}/fy/${fy}?${qs}`);
  }

  return (
    <Suspense fallback={<ListPageSkeleton />}>
      <FileExplorerClient
        key={`customer-${customerId}-fy-${fy}`}
        orgId={orgId}
        initialCustomerId={customerId}
        initialFyKey={fy}
      />
    </Suspense>
  );
}
