import { describe, expect, it } from "vitest";
import {
  normalizeCompanyFeatures,
  normalizeTdsDetails,
  normalizePersonResponsible,
  DEFAULT_COMPANY_FEATURES,
} from "@/lib/company/statutory";
import {
  companyFeaturesSchema,
  gstRegistrationSchema,
} from "@/lib/validations/company-statutory";

describe("company statutory helpers", () => {
  it("normalizes empty features to defaults", () => {
    expect(normalizeCompanyFeatures(null)).toEqual(DEFAULT_COMPANY_FEATURES);
  });

  it("accepts boolean-like feature values and preserves full F11 set", () => {
    const normalized = normalizeCompanyFeatures({
      enableGst: true,
      enableTds: "Yes",
      enableTcs: false,
      enableMultiplePriceLevels: "true",
    });
    expect(normalized).toMatchObject({
      enableGst: "true",
      enableTds: "true",
      enableTcs: "false",
      enableMultiplePriceLevels: "true",
      maintainAccounts: "true",
    });
  });

  it("normalizes TDS details including person responsible", () => {
    const tds = normalizeTdsDetails({
      tan: "ABCD12345E",
      deductorType: "Company",
      personResponsibleEnabled: "true",
      personResponsible: { name: "Ravi Kumar", pan: "ABCDE1234F" },
    });
    expect(tds).toMatchObject({
      tan: "ABCD12345E",
      deductorType: "Company",
      personResponsibleEnabled: "true",
    });
    expect(normalizePersonResponsible(tds.personResponsible).name).toBe(
      "Ravi Kumar"
    );
  });

  it("validates company features schema with full F11 payload", () => {
    const parsed = companyFeaturesSchema.safeParse(DEFAULT_COMPANY_FEATURES);
    expect(parsed.success).toBe(true);
  });

  it("requires a valid Indian state for GST registration", () => {
    const bad = gstRegistrationSchema.safeParse({
      state: "Narnia",
      registrationType: "Regular",
    });
    expect(bad.success).toBe(false);

    const good = gstRegistrationSchema.safeParse({
      state: "Karnataka",
      registrationType: "Regular",
      gstin: "29AAICB3918J1CT",
    });
    expect(good.success).toBe(true);
  });
});
