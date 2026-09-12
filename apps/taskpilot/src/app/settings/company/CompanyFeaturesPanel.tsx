"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Settings2, AlertTriangle } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { API_ERRORS } from "@/lib/constants";
import {
  DEFAULT_COMPANY_FEATURES,
  type CompanyFeatures,
  type YesNo,
} from "@/lib/company/statutory";
import { YesNoField } from "./YesNoField";

type CompanyFeaturesPanelProps = {
  hasCompanyProfile: boolean;
};

type FeatureRow = {
  key: keyof CompanyFeatures;
  label: string;
  description?: string;
  /** Shown only when this parent feature is Yes */
  dependsOn?: keyof CompanyFeatures;
};

type FeatureSection = {
  title: string;
  rows: FeatureRow[];
};

const FEATURE_SECTIONS: FeatureSection[] = [
  {
    title: "Accounting",
    rows: [
      { key: "maintainAccounts", label: "Maintain Accounts" },
      { key: "enableBillWiseEntry", label: "Enable Bill-wise entry" },
      { key: "enableCostCentres", label: "Enable Cost Centres" },
      { key: "enableInterestCalculation", label: "Enable Interest Calculation" },
    ],
  },
  {
    title: "Inventory",
    rows: [
      { key: "maintainInventory", label: "Maintain Inventory" },
      {
        key: "integrateAccountsWithInventory",
        label: "Integrate Accounts with Inventory",
      },
      {
        key: "enableMultiplePriceLevels",
        label: "Enable multiple Price Levels",
        description: "Unlocks Price Levels under Statutory",
      },
      { key: "enableBatches", label: "Enable Batches" },
      {
        key: "maintainExpiryDateForBatches",
        label: "Maintain Expiry Date for Batches",
        dependsOn: "enableBatches",
      },
      { key: "enableJobOrderProcessing", label: "Enable Job Order Processing" },
      { key: "enableCostTracking", label: "Enable Cost Tracking" },
      { key: "enableJobCosting", label: "Enable Job Costing" },
      {
        key: "useDiscountColumnInInvoices",
        label: "Use Discount column in invoices",
      },
      {
        key: "useSeparateActualAndBilledQty",
        label: "Use separate Actual and Billed Quantity columns in invoices",
      },
    ],
  },
  {
    title: "Taxation",
    rows: [
      {
        key: "enableGst",
        label: "Enable Goods and Services Tax (GST)",
        description: "Multi-GSTIN, e-Way Bill, e-Invoice",
      },
      {
        key: "setAlterCompanyGstRateDetails",
        label: "Set/Alter Company GST Rate and Other Details",
        dependsOn: "enableGst",
        description: "HSN/SAC rates, LUT, reverse charge flags",
      },
      { key: "enableTds", label: "Enable Tax Deducted at Source (TDS)" },
      { key: "enableTcs", label: "Enable Tax Collected at Source (TCS)" },
      { key: "enableVat", label: "Enable Value Added Tax (VAT)" },
      { key: "enableExcise", label: "Enable Excise" },
      { key: "enableServiceTax", label: "Enable Service Tax" },
    ],
  },
  {
    title: "Online Access",
    rows: [
      {
        key: "enableBrowserAccessForReports",
        label: "Enable Browser Access for Reports",
      },
      {
        key: "enableRemoteAccessSync",
        label: "Enable remote access & synchronisation",
      },
    ],
  },
  {
    title: "Payroll",
    rows: [
      { key: "maintainPayroll", label: "Maintain Payroll" },
      {
        key: "enablePayrollStatutory",
        label: "Enable Payroll Statutory",
        dependsOn: "maintainPayroll",
      },
    ],
  },
  {
    title: "Others",
    rows: [
      {
        key: "enablePaymentRequest",
        label: "Enable Payment Request to share payment link/QR code",
      },
      { key: "enableMultipleAddresses", label: "Enable multiple addresses" },
      { key: "markModifiedVouchers", label: "Mark modified vouchers" },
    ],
  },
];

export function CompanyFeaturesPanel({
  hasCompanyProfile,
}: CompanyFeaturesPanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [features, setFeatures] = useState<CompanyFeatures>(
    DEFAULT_COMPANY_FEATURES
  );
  const [baseline, setBaseline] = useState<CompanyFeatures>(
    DEFAULT_COMPANY_FEATURES
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const data = await apiClient.get<{
          ok: boolean;
          features: CompanyFeatures;
        }>(API.COMPANY_FEATURES, API_ERRORS.COMPANY_FEATURES_LOAD);
        if (!mounted) return;
        setFeatures(data.features);
        setBaseline(data.features);
      } catch (e) {
        toast.error(String(e));
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const isDirty = JSON.stringify(features) !== JSON.stringify(baseline);

  const setFeature = (key: keyof CompanyFeatures, value: YesNo) => {
    setFeatures((prev) => {
      const next = { ...prev, [key]: value };
      // Cascade: turning parent Off resets dependents
      if (key === "enableBatches" && value === "false") {
        next.maintainExpiryDateForBatches = "false";
      }
      if (key === "enableGst" && value === "false") {
        next.setAlterCompanyGstRateDetails = "false";
      }
      if (key === "maintainPayroll" && value === "false") {
        next.enablePayrollStatutory = "false";
      }
      return next;
    });
  };

  const onSave = async () => {
    if (!hasCompanyProfile) {
      toast.error("Create a company profile first (About tab).");
      return;
    }
    setSaving(true);
    try {
      const data = await apiClient.patch<{
        ok: boolean;
        features: CompanyFeatures;
      }>(API.COMPANY_FEATURES, features, API_ERRORS.COMPANY_FEATURES_UPDATE);
      setFeatures(data.features);
      setBaseline(data.features);
      toast.success("Company features updated");
    } catch (e) {
      toast.error(String(e));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5">
        <div className="rounded-md bg-muted p-1.5">
          <Settings2 className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Company Features</h3>
          <p className="text-xs text-muted-foreground">
            Enable modules for this company. Taxation and price levels unlock
            detail forms under Statutory.
          </p>
        </div>
      </div>

      {!hasCompanyProfile && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Company profile required</AlertTitle>
          <AlertDescription>
            Save basic company details on the About tab before configuring
            features.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 items-start">
        {FEATURE_SECTIONS.map((section) => (
          <div key={section.title} className="rounded-lg border divide-y">
            <div className="px-3 py-2 bg-muted/40">
              <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {section.title}
              </Label>
            </div>
            {section.rows.map((row) => {
              if (row.dependsOn && features[row.dependsOn] !== "true") {
                return null;
              }
              return (
                <div
                  key={row.key}
                  className="flex items-center gap-3 px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-snug">
                      {row.label}
                    </p>
                    {row.description ? (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {row.description}
                      </p>
                    ) : null}
                  </div>
                  <YesNoField
                    id={`feature-${row.key}`}
                    label=""
                    value={features[row.key]}
                    onChange={(next) => setFeature(row.key, next)}
                    disabled={!hasCompanyProfile || saving}
                    className="shrink-0"
                  />
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!isDirty || saving}
          onClick={() => setFeatures(baseline)}
        >
          Reset
        </Button>
        <Button
          type="button"
          loading={saving}
          loadingText="Saving…"
          disabled={!isDirty || !hasCompanyProfile}
          onClick={onSave}
        >
          Accept
        </Button>
      </div>
    </div>
  );
}
