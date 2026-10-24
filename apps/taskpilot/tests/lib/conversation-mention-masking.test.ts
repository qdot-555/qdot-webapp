import { describe, expect, it, vi } from "vitest";

vi.mock("@/data/store", () => ({ db: {} }));

import {
  anonymizeMentionsForPreview,
  maskMentions,
  mentionedMemberIds,
  MASKED_CUSTOMER_LABEL,
  MASKED_MEMBER_LABEL,
} from "@/lib/conversation/neighbors";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const CUST = "33333333-3333-4333-8333-333333333333";
const span = (type: string, id: string, label: string) => `<span data-mention data-type="${type}" data-id="${id}">@${label}</span>`;

describe("mention masking", () => {
  const body = `<p>Hi ${span("member", A, "Asha")} and ${span("member", B, "Bala")}, see ${span("customer", CUST, "Acme")}</p>`;

  it("keeps the chips the reader may see and replaces the others by a neutral label (no name, no id)", () => {
    const out = maskMentions(body, (type, id) => type === "member" && id === A);
    expect(out).toContain(span("member", A, "Asha"));
    expect(out).not.toContain("Bala");
    expect(out).not.toContain(B);
    expect(out).not.toContain("Acme");
    expect(out).not.toContain(CUST);
    expect(out).toContain(MASKED_MEMBER_LABEL);
    expect(out).toContain(MASKED_CUSTOMER_LABEL);
  });

  it("masks plain-text tokens the same way", () => {
    const out = maskMentions(`ping @[Bala](member:${B}) and @[Asha](member:${A})`, (_t, id) => id === A);
    expect(out).toBe(`ping ${MASKED_MEMBER_LABEL} and @[Asha](member:${A})`);
  });

  it("leaves bodies without mentions untouched", () => {
    expect(maskMentions("<p>plain</p>", () => false)).toBe("<p>plain</p>");
  });

  it("lists mentioned member ids (not customers)", () => {
    expect(mentionedMemberIds([body, `@[X](member:${A})`]).sort()).toEqual([A, B].sort());
  });

  it("notification previews carry no names at all", () => {
    const out = anonymizeMentionsForPreview(body);
    for (const name of ["Asha", "Bala", "Acme", A, B, CUST]) expect(out).not.toContain(name);
    expect(out).toContain("@someone");
  });
});
