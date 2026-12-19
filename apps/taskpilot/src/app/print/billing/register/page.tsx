import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { REGISTER_PRINT_CSS, RegisterPrint } from "@/components/billing/report/RegisterPrint";
import { loadRegister } from "@/lib/billing/report/register-server";
import { requireBillingContext } from "@/lib/billing/server";
import { todayIst } from "@/lib/billing/types";

export const metadata: Metadata = { title: "Print · TaskPilot", robots: { index: false } };

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * A Billing list as a register with nothing around it, for the report route
 * to print in a headless browser as the signed-in user.
 */
export default async function BillingRegisterPrintPage({ searchParams }: PageProps) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) if (typeof v === "string") params.set(k, v);

  const { ctx } = await requireBillingContext();
  if (!ctx) notFound();
  const loaded = await loadRegister(ctx, params);
  if ("error" in loaded) notFound();

  return (
    <>
      <style>{REGISTER_PRINT_CSS}</style>
      <RegisterPrint rows={loaded.rows} meta={loaded.meta} today={todayIst()} />
    </>
  );
}
