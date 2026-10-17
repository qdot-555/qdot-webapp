import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Receipt } from "lucide-react";
import AuthenticatedAppShell from "@/components/layout/AuthenticatedAppShell";
import { AccessDenied } from "@/components/access/AccessDenied";
import { BillingNav } from "@/components/billing/BillingNav";
import { getUserContext } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Billing · TaskPilot",
};

/**
 * Printing a document prints only the document. The document view portals a
 * copy of the sheet to <body> as #billing-print-root; in print everything else
 * under <body> is taken out of the layout, so the sheet flows across pages.
 * The portal adds its template's @page rule after this one, so it wins.
 */
const PRINT_CSS = `
#billing-print-root { display: none; }
@page { size: A4; margin: 12mm; }
@media print {
  body > *:not(#billing-print-root) { display: none !important; }
  html, body { background: white !important; height: auto !important; overflow: visible !important; }
  #billing-print-root { display: block !important; }
  #billing-print-root .billing-sheet {
    max-width: none !important; box-shadow: none !important; border: none !important;
    border-radius: 0 !important; padding: 0 !important; overflow: visible !important;
    background: white !important; color: black !important;
  }
  #billing-print-root tr { break-inside: avoid; }
  #billing-print-root .billing-sheet + .billing-sheet { break-before: page; }
  .billing-no-print { display: none !important; }
}
`;

export default async function BillingLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");

  const ws = ctx.activeWorkspace;
  const isOrg = ws?.type === "organization" && !!ws.orgId;

  return (
    <AuthenticatedAppShell>
      <style>{PRINT_CSS}</style>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        <header className="billing-no-print mb-4 flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/20">
            <Receipt className="h-5 w-5 text-primary" aria-hidden />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
            <p className="text-sm text-muted-foreground">
              GST invoices, quotations and the payments against them.
            </p>
          </div>
        </header>
        {isOrg ? (
          <>
            <BillingNav />
            {/* Keyed on the workspace: switching remounts the page, so no form keeps
                another organization's settings or document in its state. */}
            <div key={ws.id} className="pt-6">
              {children}
            </div>
          </>
        ) : (
          <AccessDenied
            icon="alert"
            tone="warning"
            title="Billing needs an organization workspace"
            description="Invoices are raised to your organization's customers, so billing works inside an organization workspace. Switch to one from the workspace menu, or create an organization."
            primaryAction={{ href: "/settings/organization/hub", label: "Organization settings" }}
          />
        )}
      </div>
    </AuthenticatedAppShell>
  );
}
