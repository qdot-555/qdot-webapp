import { PurchaseEditorPage } from "@/components/purchases/PurchaseEditorPage";

export default async function EditPurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PurchaseEditorPage id={id} />;
}
