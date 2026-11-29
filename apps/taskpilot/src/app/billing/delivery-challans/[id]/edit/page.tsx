"use client";

import { use } from "react";
import { EditDocument } from "@/components/billing/EditDocument";

export default function EditDeliveryChallanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <EditDocument id={id} type="delivery_challan" />;
}
