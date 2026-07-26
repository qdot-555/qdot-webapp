import { describe, expect, it } from "vitest";
import {
  buildCompanyPanVerificationFailureUpdate,
  buildCompanyPanVerificationPendingUpdate,
  buildCompanyPanVerificationResetUpdate,
  buildCompanyPanVerificationUpdate,
} from "@/lib/identity/company-pan";
import { extractPanFromGstin, gstinMatchesPan } from "@/lib/identity/tax-ids";
import type { VerifiedIdentity } from "@/lib/identity/types";
import { companyProfileSchema } from "@/lib/validations/profile";

const sampleIdentity = (overrides: Partial<VerifiedIdentity> = {}): VerifiedIdentity => ({
  provider: "setu",
  reference: "ref-1",
  verifiedName: "ACME PRIVATE LIMITED",
  verifiedDob: null,
  verifiedGender: null,
  verifiedAddress: null,
  city: null,
  state: null,
  country: null,
  pinCode: null,
  pan: "AAICB3918J",
  documentType: "PAN",
  metadata: {
    firstName: "ACME",
    category: "Company",
  },
  ...overrides,
});

describe("extractPanFromGstin", () => {
  it("extracts the embedded PAN from a valid GSTIN", () => {
    expect(extractPanFromGstin("27AAICB3918J1CT")).toBe("AAICB3918J");
  });

  it("returns null for invalid GSTIN", () => {
    expect(extractPanFromGstin("not-a-gstin")).toBeNull();
    expect(extractPanFromGstin("")).toBeNull();
  });
});

describe("gstinMatchesPan", () => {
  it("returns true when either value is empty", () => {
    expect(gstinMatchesPan("", "AAICB3918J")).toBe(true);
    expect(gstinMatchesPan("27AAICB3918J1CT", "")).toBe(true);
    expect(gstinMatchesPan(null, null)).toBe(true);
  });

  it("returns true when GSTIN embeds the same PAN", () => {
    expect(gstinMatchesPan("27AAICB3918J1CT", "AAICB3918J")).toBe(true);
    expect(gstinMatchesPan("27aaicb3918j1ct", "aaicb3918j")).toBe(true);
  });

  it("returns false when GSTIN embeds a different PAN", () => {
    expect(gstinMatchesPan("27AAICB3918J1CT", "ABCDE1234F")).toBe(false);
  });

  it("returns true when values are present but invalid (no conflict check)", () => {
    expect(gstinMatchesPan("invalid", "also-bad")).toBe(true);
  });
});

describe("buildCompanyPanVerificationUpdate", () => {
  it("marks PAN verified and stores panNumber", () => {
    const update = buildCompanyPanVerificationUpdate(sampleIdentity(), {
      companyName: "Existing Co",
      gstIdentityStatus: "unverified",
    });
    expect(update.panVerificationStatus).toBe("verified");
    expect(update.panNumber).toBe("AAICB3918J");
    expect(update.panConsentGiven).toBe("true");
    expect(update.companyName).toBeUndefined();
  });

  it("soft-fills companyName when empty and GST is not verified", () => {
    const update = buildCompanyPanVerificationUpdate(sampleIdentity(), {
      companyName: "  ",
      gstIdentityStatus: "unverified",
    });
    expect(update.companyName).toBe("ACME PRIVATE LIMITED");
  });

  it("does not soft-fill companyName when GST is verified", () => {
    const update = buildCompanyPanVerificationUpdate(sampleIdentity(), {
      companyName: "",
      gstIdentityStatus: "verified",
    });
    expect(update.companyName).toBeUndefined();
  });
});

describe("company pan verification status builders", () => {
  it("builds pending and failure payloads", () => {
    expect(buildCompanyPanVerificationPendingUpdate("setu")).toMatchObject({
      panVerificationStatus: "pending",
      panVerificationProvider: "setu",
    });
    expect(
      buildCompanyPanVerificationFailureUpdate("setu", "boom")
    ).toMatchObject({
      panVerificationStatus: "failed",
      panVerifiedMetadata: { failureReason: "boom" },
    });
  });

  it("resets verification fields", () => {
    expect(buildCompanyPanVerificationResetUpdate()).toMatchObject({
      panVerificationStatus: "unverified",
      panVerificationProvider: null,
      panVerifiedName: null,
    });
  });
});

describe("companyProfileSchema panNumber", () => {
  const base = {
    companyName: "Acme",
    panNumber: "AAICB3918J",
  };

  it("requires a valid PAN", () => {
    expect(companyProfileSchema.safeParse(base).success).toBe(true);
    expect(companyProfileSchema.safeParse({ ...base, panNumber: "" }).success).toBe(
      false
    );
    expect(
      companyProfileSchema.safeParse({ ...base, panNumber: "invalid" }).success
    ).toBe(false);
  });

  it("accepts lowercase PAN that matches format after normalize intent", () => {
    // Schema uppercases via refine on trimmed upper — input must match regex after toUpperCase
    expect(
      companyProfileSchema.safeParse({ ...base, panNumber: "aaicb3918j" }).success
    ).toBe(true);
  });
});
