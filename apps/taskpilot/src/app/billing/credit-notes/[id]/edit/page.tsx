"use client";

import { use } from "react";
import { EditDocument } from "@/components/billing/EditDocument";

export default function EditCreditNotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <EditDocument id={id} type="credit_note" />;
}
