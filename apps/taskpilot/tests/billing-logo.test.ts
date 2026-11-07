import { describe, expect, it } from "vitest";
import { sellerSnapshot } from "@/lib/billing/company";
import {
  billingSettingsInputSchema,
  DEFAULT_BILLING_SETTINGS,
  readBillingSettings,
} from "@/lib/billing/settings";

const PNG = "data:image/png;base64,iVBORw0KGgo=";

type Company = Parameters<typeof sellerSnapshot>[0];
const company = (logoUrl: string | null) =>
  ({ profile: { companyName: "Acme", logoUrl }, orgName: "Acme", registrations: [] }) as unknown as Company;

describe("billing logo", () => {
  it("is empty by default and kept when saved", () => {
    expect(DEFAULT_BILLING_SETTINGS.logoUrl).toBe("");
    expect(readBillingSettings({ billing: { logoUrl: PNG } }).logoUrl).toBe(PNG);
  });

  it("reads a bad stored value as no logo, without losing the rest", () => {
    const s = readBillingSettings({ billing: { logoUrl: "https://example.com/x.png", notes: "Hi" } });
    expect(s.logoUrl).toBe("");
    expect(s.notes).toBe("Hi");
  });

  it("accepts only a small PNG, JPEG or WebP image", () => {
    const ok = billingSettingsInputSchema.safeParse({ ...DEFAULT_BILLING_SETTINGS, logoUrl: PNG });
    expect(ok.success).toBe(true);
    const svg = billingSettingsInputSchema.safeParse({ ...DEFAULT_BILLING_SETTINGS, logoUrl: "data:image/svg+xml;base64,PHN2Zz4=" });
    expect(svg.success).toBe(false);
    const big = billingSettingsInputSchema.safeParse({ ...DEFAULT_BILLING_SETTINGS, logoUrl: PNG + "A".repeat(200_000) });
    expect(big.success).toBe(false);
  });

  it("prints the uploaded logo first, then the organization profile's", () => {
    const uploaded = { ...DEFAULT_BILLING_SETTINGS, logoUrl: PNG };
    expect(sellerSnapshot(company("https://cdn.example.com/logo.png"), uploaded, null).logoUrl).toBe(PNG);
    expect(sellerSnapshot(company("https://cdn.example.com/logo.png"), DEFAULT_BILLING_SETTINGS, null).logoUrl).toBe(
      "https://cdn.example.com/logo.png"
    );
    expect(sellerSnapshot(company(null), DEFAULT_BILLING_SETTINGS, null).logoUrl).toBeNull();
  });
});
