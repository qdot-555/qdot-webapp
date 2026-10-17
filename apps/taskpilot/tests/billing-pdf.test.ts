import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/** The PDF route: who may ask, which copies reach the print page, and the file it sends. */
const fake = vi.hoisted(() => ({ renderPdf: vi.fn(), findDocumentRow: vi.fn() }));

vi.mock("@/lib/billing/pdf", () => ({
  PdfUnavailableError: class PdfUnavailableError extends Error {},
  renderPdf: fake.renderPdf,
}));
vi.mock("@/lib/billing/server", async () => {
  const { NextResponse } = await import("next/server");
  return {
    billingError: (error: string, status: number) => NextResponse.json({ ok: false, error }, { status }),
    billingFailure: () => NextResponse.json({ ok: false, error: "failed" }, { status: 500 }),
    isUuid: (v: string) => /^[0-9a-f-]{36}$/.test(v),
    findDocumentRow: fake.findDocumentRow,
    requireBillingContext: async () => ({ ctx: { userId: "u1", orgId: "org-1", workspaceId: "ws-1", canEdit: false, canManage: false } }),
  };
});

import { GET } from "@/app/api/billing/documents/[id]/pdf/route";
import { parseCopies } from "@/components/billing/templates/model";
import { documentFileName } from "@/lib/billing/types";

const ID = "7ca198ab-db3b-4b3a-a557-c280da3c8827";
const get = (id: string, query = "") =>
  GET(new NextRequest(`http://localhost/api/billing/documents/${id}/pdf${query}`, { headers: { cookie: "sb-auth=abc" } }), {
    params: Promise.resolve({ id }),
  });

beforeEach(() => {
  fake.renderPdf.mockReset().mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
  fake.findDocumentRow.mockReset().mockResolvedValue({ id: ID, number: "INV/26-27/0001" });
});

describe("PDF helpers", () => {
  it("keeps only the copies it knows, in print order", () => {
    expect(parseCopies("supplier,original,bogus")).toEqual(["original", "supplier"]);
    expect(parseCopies(null)).toEqual([]);
  });

  it("turns a document number into a file name", () => {
    expect(documentFileName("INV/26-27/0001")).toBe("INV-26-27-0001");
  });
});

describe("GET /api/billing/documents/[id]/pdf", () => {
  it("sends the PDF as an attachment named after the number, for any member", async () => {
    const res = await get(ID, "?copies=original,transport,<script>");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="INV-26-27-0001.pdf"');
    expect(fake.renderPdf).toHaveBeenCalledWith({
      path: `/print/billing/${ID}?copies=original,transport`,
      cookies: [{ name: "sb-auth", value: "abc" }],
      workspaceId: "ws-1",
    });
  });

  it("says not found for a document outside the workspace, without starting a browser", async () => {
    fake.findDocumentRow.mockResolvedValue(null);
    expect((await get(ID)).status).toBe(404);
    expect((await get("not-a-uuid")).status).toBe(404);
    expect(fake.renderPdf).not.toHaveBeenCalled();
  });
});
