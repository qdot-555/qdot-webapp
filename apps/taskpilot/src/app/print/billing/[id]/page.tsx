import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PRINT_CSS, PrintSheets, parseCopies } from "@/components/billing/PrintableDocument";
import { isUuid, loadDocument, requireBillingContext } from "@/lib/billing/server";

export const metadata: Metadata = { title: "Print · TaskPilot", robots: { index: false } };

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ copies?: string }>;
};

/**
 * One document's sheets with nothing around them, for the PDF route to print
 * in a headless browser as the signed-in user.
 */
export default async function BillingPrintPage({ params, searchParams }: PageProps) {
  const [{ id }, { copies }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const { ctx } = await requireBillingContext();
  if (!ctx) notFound();
  const doc = await loadDocument(ctx, id);
  if (!doc) notFound();

  return (
    <>
      <style>{PRINT_CSS}</style>
      <PrintSheets doc={doc} copies={parseCopies(copies)} />
    </>
  );
}
