/**
 * GSTR-3B for a period: the sales register, with what purchases put in 3.1(d)
 * and table 4. Shared by the route and the print page. Server only.
 */

import { buildGstr3b, type Gstr3b } from "@/lib/billing/gst-export/gstr3b";
import type { Gstr1Register } from "@/lib/billing/gst-export/gstr1";
import { buildGstr3bInward, periodMonths } from "./itc";
import { loadPurchasesForReturn } from "./server";

export async function gstr3bWithPurchases(
  workspaceId: string,
  loaded: { register: Gstr1Register; gstin: string; months: number; range: { from: string; to: string } }
): Promise<Gstr3b> {
  const months = periodMonths(loaded.range.from, loaded.months);
  const bills = await loadPurchasesForReturn(workspaceId, loaded.range, months);
  const inward = buildGstr3bInward(bills, { gstin: loaded.gstin, from: loaded.range.from, to: loaded.range.to, months });
  return buildGstr3b(loaded.register, inward);
}
