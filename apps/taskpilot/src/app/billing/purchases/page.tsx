import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PurchaseList } from "@/components/purchases/PurchaseList";

export default function PurchasesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <PurchaseList />
    </Suspense>
  );
}
