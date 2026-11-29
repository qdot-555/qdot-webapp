import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Receipt } from "lucide-react";
import AuthenticatedAppShell from "@/components/layout/AuthenticatedAppShell";
import { AccessDenied } from "@/components/access/AccessDenied";
import { BillingNav } from "@/components/billing/BillingNav";
import { PRINT_CSS } from "@/components/billing/PrintableDocument";
import { getUserContext } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Billing · TaskPilot",
};

export default async function BillingLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");

  const ws = ctx.activeWorkspace;
  const isOrg = ws?.type === "organization" && !!ws.orgId;

  return (
    <AuthenticatedAppShell>
      <style>{PRINT_CSS}</style>
      <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-8 lg:py-6">
        <header className="billing-no-print mb-4 flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/20">
            <Receipt className="h-5 w-5 text-primary" aria-hidden />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
            <p className="text-sm text-muted-foreground">
              GST invoices, quotations, delivery challans and the payments against them.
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
