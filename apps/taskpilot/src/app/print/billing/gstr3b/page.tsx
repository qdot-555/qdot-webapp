import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Gstr3bView } from "@/components/billing/gst-returns/Gstr3bView";
import { loadCompany } from "@/lib/billing/company";
import { loadPeriodReturn } from "@/lib/billing/gst-export/period-return";
import { periodLabel } from "@/lib/billing/gst-export/summary";
import { requireBillingContext } from "@/lib/billing/server";
import { istNow } from "@/lib/billing/report/register-server";
import { gstr3bWithPurchases } from "@/lib/purchases/gstr3b-server";

export const metadata: Metadata = { title: "Print · TaskPilot", robots: { index: false } };

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const CSS = `
@page { size: A4 portrait; margin: 12mm; }
html, body { background: #fff !important; color: #111 !important; }
body { font-size: 11px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.g3b-sheet { max-width: 186mm; margin: 0 auto; }
.g3b-sheet table td, .g3b-sheet table th { padding: 5px 8px; }
.g3b-sheet .grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); }
`;

/** GSTR-3B for a period with nothing around it, for the route to print as the signed-in user. */
export default async function Gstr3bPrintPage({ searchParams }: PageProps) {
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) if (typeof v === "string") params.set(k, v);

  const { ctx } = await requireBillingContext();
  if (!ctx) notFound();
  const [loaded, company] = await Promise.all([loadPeriodReturn(ctx, params), loadCompany(ctx.orgId)]);
  if ("error" in loaded) notFound();
  const g3 = await gstr3bWithPurchases(ctx.workspaceId, loaded);
  const name = company.profile?.companyName || company.orgName;

  return (
    <>
      <style>{CSS}</style>
      <main className="g3b-sheet">
        <header className="mb-3 flex items-end justify-between border-b pb-3">
          <div>
            <h1 className="text-lg font-bold">GSTR-3B</h1>
            <p className="font-semibold">{name}</p>
            <p>
              GSTIN <span className="font-mono">{loaded.gstin}</span> · Return period{" "}
              {periodLabel(loaded.period, loaded.months)} ({loaded.range.from.split("-").reverse().join("-")} to{" "}
              {loaded.range.to.split("-").reverse().join("-")})
            </p>
          </div>
          <p className="text-right text-[10px] text-neutral-500">
            Made on {istNow(new Date())}
            <br />
            From the sales and purchases in Billing
          </p>
        </header>
        <div className="rounded-lg border">
          <Gstr3bView r={g3} />
        </div>
        <p className="mt-3 text-[10px] text-neutral-500">
          A working copy to check against the portal before filing; it is not the filed return. Dashes are figures the
          portal works out or Billing does not record.
        </p>
      </main>
    </>
  );
}
