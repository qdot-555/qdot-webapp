import { PurchaseView } from "@/components/purchases/PurchaseView";

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PurchaseView id={id} />;
}
