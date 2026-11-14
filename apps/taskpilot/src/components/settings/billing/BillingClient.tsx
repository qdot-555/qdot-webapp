"use client";

import { useState } from "react";
import { Check, CreditCard, Receipt, Shield, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { SettingsPageLayout } from "@/components/settings";
import { toast } from "sonner";

const PLANS = [
  {
    name: "Starter",
    price: "₹0",
    period: "forever",
    description: "For individuals and small firms getting started.",
    features: [
      "Up to 5 team members",
      "Unlimited tasks and Kanban boards",
      "Customer Portal access",
      "Google Drive file storage",
      "Basic reporting & worklogs",
    ],
    current: true,
  },
  {
    name: "Professional",
    price: "₹799",
    period: "per user / month",
    description: "For growing accounting practices and agencies.",
    features: [
      "Unlimited team members",
      "Advanced Workflow Rules & Transitions",
      "Credential Vault & Audit Trails",
      "Statutory & Tax Compliance reports",
      "Priority Email & Phone Support",
    ],
    current: false,
  },
  {
    name: "Enterprise",
    price: "₹1,499",
    period: "per user / month",
    description: "For multi-branch enterprises requiring dedicated compliance.",
    features: [
      "Multi-branch hierarchy & permissions",
      "Custom SLA & Dedicated Account Manager",
      "S3 & BYO Cloud Storage connectors",
      "Automated Tally / ERP Sync connectors",
      "Custom Data Retention & Backups",
    ],
    current: false,
  },
];

export function BillingClient() {
  const [downloading, setDownloading] = useState(false);
  const handleUpgrade = (planName: string) => {
    toast.info(`Contacting billing support for ${planName} plan upgrade.`);
  };

  const handleDownloadInvoice = () => {
    if (downloading) return;
    setDownloading(true);
    const toastId = toast.loading("Preparing invoice INV-2026-001…");
    setTimeout(() => {
      setDownloading(false);
      toast.success("Downloaded INV-2026-001.pdf", { id: toastId });
    }, 700);
  };

  return (
    <SettingsPageLayout
      icon={Receipt}
      title="Billing & Subscriptions"
      description="Manage your subscription plan, seat licensing, payment methods, and invoices"
      maxWidth="full"
      variant="plain"
    >
      <div className="space-y-8">
        {/* Current Plan Summary Card */}
        <Card className="bg-gradient-to-r from-muted/50 to-muted/20 border">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-xl">Active Plan: Starter Tier</CardTitle>
                <Badge variant="secondary" className="bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                  Active
                </Badge>
              </div>
              <CardDescription className="mt-1">
                Your workspace is currently on the free Starter plan with standard limits.
              </CardDescription>
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold">₹0</div>
              <div className="text-xs text-muted-foreground">Renewal: Automatic</div>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
            <div className="rounded-lg border bg-background p-3">
              <div className="text-xs text-muted-foreground">Active Seats</div>
              <div className="text-lg font-semibold mt-1">Unlimited Free Users</div>
            </div>
            <div className="rounded-lg border bg-background p-3">
              <div className="text-xs text-muted-foreground">Storage Engine</div>
              <div className="text-lg font-semibold mt-1">Cloud / Google Drive</div>
            </div>
            <div className="rounded-lg border bg-background p-3">
              <div className="text-xs text-muted-foreground">Billing Currency</div>
              <div className="text-lg font-semibold mt-1">INR (₹) / GST Included</div>
            </div>
          </CardContent>
        </Card>

        {/* Plan Selection Cards */}
        <div>
          <h3 className="text-lg font-semibold mb-4">Available Plans</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PLANS.map((p) => (
              <Card key={p.name} className={p.current ? "border-primary shadow-sm" : ""}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg">{p.name}</CardTitle>
                    {p.current && <Badge>Current Plan</Badge>}
                  </div>
                  <div className="mt-2">
                    <span className="text-3xl font-extrabold">{p.price}</span>
                    <span className="text-xs text-muted-foreground ml-1">/ {p.period}</span>
                  </div>
                  <CardDescription className="mt-2 text-xs">{p.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {p.features.map((feat) => (
                    <div key={feat} className="flex items-start text-xs gap-2">
                      <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </div>
                  ))}
                </CardContent>
                <CardFooter>
                  <Button
                    variant={p.current ? "outline" : "default"}
                    className="w-full"
                    onClick={() => handleUpgrade(p.name)}
                  >
                    {p.current ? "Manage Details" : "Upgrade to " + p.name}
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>
        </div>

        {/* Invoices History Table */}
        <div>
          <h3 className="text-lg font-semibold mb-3">Billing History & Invoices</h3>
          <div className="rounded-md border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice ID</TableHead>
                  <TableHead>Billing Date</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[100px]">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-mono text-xs">INV-2026-001</TableCell>
                  <TableCell>{new Date().toLocaleDateString()}</TableCell>
                  <TableCell>Starter Tier (Free Onboarding)</TableCell>
                  <TableCell>₹0.00</TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="text-emerald-600">
                      Paid
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={downloading}
                      onClick={handleDownloadInvoice}
                    >
                      {downloading ? <LoadingSpinner size="sm" className="mr-1.5" /> : null}
                      {downloading ? "Preparing…" : "Download"}
                    </Button>
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </div>
      </div>
    </SettingsPageLayout>
  );
}
