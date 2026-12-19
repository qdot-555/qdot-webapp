import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { GstReturns } from "@/components/billing/gst-returns/GstReturns";

export default function GstReturnsPage() {
  // The return on show is in the address (?tab=gstr3b), read on the client.
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <GstReturns />
    </Suspense>
  );
}
