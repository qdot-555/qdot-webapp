"use client";

import { use } from "react";
import { DocumentView } from "@/components/billing/DocumentView";

export default function DebitNotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <DocumentView id={id} type="debit_note" />;
}
