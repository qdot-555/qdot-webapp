import { NextRequest, NextResponse } from "next/server";
import {
  billingError,
  billingFailure,
  loadDocument,
  requireBillingContext,
  updateDocument,
} from "@/lib/billing/server";
import { billingDocumentInputSchema } from "@/lib/billing/validation";

type RouteContext = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f-]{36}$/i;

/** GET /api/billing/documents/[id] — the document with its lines and payments. */
export async function GET(_req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  const { id } = await context.params;
  if (!UUID.test(id)) return billingError("Document not found.", 404);

  try {
    const document = await loadDocument(ctx, id);
    if (!document) return billingError("Document not found.", 404);
    return NextResponse.json({ ok: true, document });
  } catch (e) {
    return billingFailure(e, "load the document");
  }
}

/** PUT /api/billing/documents/[id] — replace the contents; the number is kept. */
export async function PUT(req: NextRequest, context: RouteContext) {
  const { ctx, response } = await requireBillingContext();
  if (!ctx) return response;
  if (!ctx.canEdit) return billingError("Viewers cannot edit documents.", 403);
  const { id } = await context.params;
  if (!UUID.test(id)) return billingError("Document not found.", 404);

  const body = await req.json().catch(() => null);
  const parsed = billingDocumentInputSchema.safeParse(body);
  if (!parsed.success) {
    return billingError(parsed.error.issues[0]?.message ?? "Invalid document", 400);
  }

  try {
    await updateDocument(ctx, id, parsed.data);
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    return billingFailure(e, "save the document");
  }
}
