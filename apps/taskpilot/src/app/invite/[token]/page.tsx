import { Suspense } from "react";
import InvitationHandler from "./InvitationHandler";
import { Skeleton } from "@/components/ui/skeleton";

interface PageProps {
  params: Promise<{ token: string }>;
}

function LoadingState() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary/5 via-background to-muted/30 p-4">
      <div className="w-full max-w-md space-y-8 text-center">
        <Skeleton className="h-16 w-16 rounded-full mx-auto" />
        <div className="space-y-2">
          <Skeleton className="h-8 w-48 mx-auto" />
          <Skeleton className="h-4 w-64 mx-auto" />
        </div>
        <Skeleton className="h-32 w-full rounded-xl" />
        <div className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    </div>
  );
}

export default async function InvitePage({ params }: PageProps) {
  const { token } = await params;
  
  return (
    <Suspense fallback={<LoadingState />}>
      <InvitationHandler token={token} />
    </Suspense>
  );
}

