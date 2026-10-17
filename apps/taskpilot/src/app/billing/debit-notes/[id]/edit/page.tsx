"use client";

import { use } from "react";
import { EditDocument } from "@/components/billing/EditDocument";

export default function EditDebitNotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <EditDocument id={id} type="debit_note" />;
}
