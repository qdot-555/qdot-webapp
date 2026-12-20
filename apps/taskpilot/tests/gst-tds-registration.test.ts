import { describe, expect, it } from "vitest";
import { gstRegistrationSchema } from "@/lib/validations/company-statutory";
import { billingRegistrations, deductorGstins, gstStatusOf, isDeductorGstin, type CompanyFacts } from "@/lib/billing/registrations";

const TDS = "29BLRA12345B1DP";
const SUPPLY = "29AAICB3918J1CO";

const reg = (over: Record<string, unknown>) =>
  gstRegistrationSchema.safeParse({ state: "Karnataka", registrationType: "Regular", ...over });

describe("a TDS deductor's GST registration in company settings", () => {
  it("is accepted as 'Tax Deductor' with a TAN-based GSTIN, never primary, no e-invoices", () => {
    const r = reg({ registrationType: "Tax Deductor", gstin: TDS, eInvoiceApplicable: "true", eWayBillApplicable: "true" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toMatchObject({ eInvoiceApplicable: "false", eWayBillApplicable: "false" });
  });

  it("needs its D GSTIN, and cannot be primary", () => {
    expect(reg({ registrationType: "Tax Deductor", gstin: "" }).error?.issues[0].message).toMatch(/D as its 14th/);
    expect(reg({ registrationType: "Tax Deductor", gstin: SUPPLY }).error?.issues[0].message).toMatch(/built on the TAN/);
    expect(reg({ registrationType: "Tax Deductor", gstin: TDS, isPrimary: "true" }).error?.issues[0].message).toMatch(/cannot be the primary/);
  });

  it("asks for the right type when a D GSTIN is entered as Regular, and checks its check character", () => {
    expect(reg({ gstin: TDS }).error?.issues[0].message).toMatch(/Choose 'Tax Deductor'/);
    expect(reg({ registrationType: "Tax Deductor", gstin: "29BLRA12345B1D5" }).success).toBe(false);
    expect(reg({ gstin: SUPPLY }).success).toBe(true);
  });
});

describe("where a deductor registration counts", () => {
  const row = (id: string, gstin: string, registrationType = "Regular", isPrimary = "false") => ({
    id,
    gstin,
    state: "Karnataka",
    isPrimary,
    registrationStatus: "Active",
    eInvoiceApplicable: "false",
    registrationType,
  });

  it("is never a GSTIN invoices go out under, but files GSTR-7", () => {
    const facts: CompanyFacts = {
      profileGstin: SUPPLY,
      enableGst: "true",
      reverseChargeApplicable: null,
      registrations: [row("a", SUPPLY, "Regular", "true"), row("b", TDS, "Tax Deductor")],
    };
    expect(billingRegistrations(facts).map((r) => r.gstin)).toEqual([SUPPLY]);
    expect(deductorGstins(facts)).toEqual([TDS]);
  });

  it("a deductor-only body is not a registered supplier, even with the D GSTIN on its profile", () => {
    const facts: CompanyFacts = {
      profileGstin: TDS,
      enableGst: "true",
      reverseChargeApplicable: null,
      registrations: [row("b", TDS, "Regular")],
    };
    expect(isDeductorGstin(TDS)).toBe(true);
    expect(billingRegistrations(facts)).toEqual([]);
    expect(gstStatusOf(facts)).toBe("unknown");
    expect(deductorGstins(facts)).toEqual([TDS]);
  });
});
