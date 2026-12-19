/**
 * A return period read from a request: the month or quarter, the GSTIN, the
 * documents and the GSTR-1 register worked out from them. Shared by the GSTR-1
 * and GSTR-3B routes so both returns are drawn from the same figures. Server only.
 */

import { loadCompany } from "../company";
import type { ExportDocument, ExportIssue } from "./common";
import { buildGstr1Register, returnPeriod, type Gstr1Register } from "./gstr1";
import { loadPeriodDocuments } from "./period-server";

export interface PeriodReturn {
  period: string;
  months: 1 | 3;
  range: { fp: string; from: string; to: string };
  gstin: string;
  /** Every GSTIN the company has, or issued a document of the period under. */
  gstins: string[];
  /** Every invoice and note of the period, under any GSTIN. */
  docs: ExportDocument[];
  /** Those under `gstin`: what the return covers. */
  ofGstin: ExportDocument[];
  register: Gstr1Register;
  issues: ExportIssue[];
}

export async function loadPeriodReturn(
  scope: { orgId: string; workspaceId: string },
  params: URLSearchParams
): Promise<PeriodReturn | { error: string }> {
  const months = params.get("months") === "3" ? 3 : 1;
  const period = params.get("period") ?? "";
  const range = returnPeriod(period, months);
  if (!range) {
    return {
      error: months === 3 ? "Pick a quarter: it starts in April, July, October or January." : "Pick a month like 2026-11.",
    };
  }

  const [company, docs] = await Promise.all([loadCompany(scope.orgId), loadPeriodDocuments(scope, range.from, range.to)]);

  // The company's GSTINs, and any a document of the period was issued under
  // since: a GSTIN changed or removed still has its return to file.
  const gstins = [
    ...new Set(
      [...company.registrations.map((r) => r.gstin), ...docs.map((d) => d.seller.gstin)]
        .filter((g): g is string => !!g?.trim())
        .map((g) => g.trim().toUpperCase())
    ),
  ];
  const requested = params.get("gstin")?.trim().toUpperCase();
  const gstin = requested && gstins.includes(requested) ? requested : gstins[0];
  if (!gstin) {
    return { error: "There is no GSTIN to file under. Add your GSTIN in the organization profile to download GST returns." };
  }

  const ofGstin = docs.filter((d) => d.seller.gstin?.trim().toUpperCase() === gstin);
  const { register, issues } = buildGstr1Register(ofGstin, { gstin, fp: range.fp });
  return { period, months, range, gstin, gstins, docs, ofGstin, register, issues };
}
