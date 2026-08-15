import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getOrgContext, getUserContext } from "@/lib/auth";
import { FileExplorerClient } from "@/components/files/FileExplorerClient";
import { ListPageSkeleton } from "@/components/loading";

export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<{ workspaceId?: string }>;
}) {
  const sp = await searchParams;
  const [user, org] = await Promise.all([getUserContext(), getOrgContext()]);
  const orgId = org?.orgId ?? user?.activeWorkspace?.orgId;
  if (!orgId) redirect("/dashboard");

  const defaultWorkspace =
    sp.workspaceId ??
    (user?.activeWorkspace?.type === "organization" ? user.activeWorkspace.id : undefined);

  // Ensure dashboard-style default workspace filter when none provided
  if (!sp.workspaceId && defaultWorkspace) {
    redirect(`/files?workspaceId=${defaultWorkspace}`);
  }

  return (
    <Suspense fallback={<ListPageSkeleton />}>
      <FileExplorerClient key="files-root" orgId={orgId} />
    </Suspense>
  );
}
