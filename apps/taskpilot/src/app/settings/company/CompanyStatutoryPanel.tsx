"use client";

import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  Pencil,
  Plus,
  Shield,
  Trash2,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { API_ERRORS } from "@/lib/constants";
import {
  DEFAULT_COMPANY_FEATURES,
  DEFAULT_EXCISE_DETAILS,
  DEFAULT_GST_RATE_DETAILS,
  DEFAULT_SERVICE_TAX_DETAILS,
  DEFAULT_TCS_DETAILS,
  DEFAULT_TDS_DETAILS,
  DEFAULT_VAT_DETAILS,
  hasValueExists,
  type CompanyFeatures,
  type CommodityRateLine,
  type CreditDaysHistoryEntry,
  type ExciseDetails,
  type ExciseTariffLine,
  type GstRateDetails,
  type GstRegistration,
  type MsmeHistoryEntry,
  type PriceLevel,
  type ServiceCategoryLine,
  type ServiceTaxDetails,
  type TaxRateLine,
  type TcsDetails,
  type TdsDetails,
  type VatDetails,
  type YesNo,
} from "@/lib/company/statutory";
import { INDIAN_STATES } from "@/lib/location/india-states";
import { YesNoField } from "./YesNoField";
import { LineItemsEditor, newLineId } from "./LineItemsEditor";
import { GstRegistrationDialog } from "./GstRegistrationDialog";
import { PersonResponsibleFields } from "./PersonResponsibleFields";

type StatutoryState = {
  cinNumber: string;
  msmeRegistrationNumber: string;
  msmeRegistrationType: string;
  msmeCreditDays: number;
  gstRateDetails: GstRateDetails;
  tdsDetails: TdsDetails;
  tcsDetails: TcsDetails;
  vatDetails: VatDetails;
  exciseDetails: ExciseDetails;
  serviceTaxDetails: ServiceTaxDetails;
};

const emptyStatutory: StatutoryState = {
  cinNumber: "",
  msmeRegistrationNumber: "",
  msmeRegistrationType: "",
  msmeCreditDays: 45,
  gstRateDetails: DEFAULT_GST_RATE_DETAILS,
  tdsDetails: DEFAULT_TDS_DETAILS,
  tcsDetails: DEFAULT_TCS_DETAILS,
  vatDetails: DEFAULT_VAT_DETAILS,
  exciseDetails: DEFAULT_EXCISE_DETAILS,
  serviceTaxDetails: DEFAULT_SERVICE_TAX_DETAILS,
};

type DetailId =
  | "gst-registration"
  | "gst-rate-details"
  | "tds"
  | "tcs"
  | "vat"
  | "excise"
  | "service-tax"
  | "pan-cin"
  | "msme"
  | "msme-history"
  | "credit-days"
  | "credit-days-history"
  | "price-levels";

type CompanyStatutoryPanelProps = {
  hasCompanyProfile: boolean;
};

type ListRow = {
  id: DetailId;
  label: string;
  valueExists?: boolean;
};

export function CompanyStatutoryPanel({
  hasCompanyProfile,
}: CompanyStatutoryPanelProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeDetail, setActiveDetail] = useState<DetailId | null>(null);
  const [features, setFeatures] = useState<CompanyFeatures>(
    DEFAULT_COMPANY_FEATURES
  );
  const [statutory, setStatutory] = useState<StatutoryState>(emptyStatutory);
  const [msmeHistory, setMsmeHistory] = useState<MsmeHistoryEntry[]>([]);
  const [creditDaysHistory, setCreditDaysHistory] = useState<
    CreditDaysHistoryEntry[]
  >([]);
  const [registrations, setRegistrations] = useState<GstRegistration[]>([]);
  const [priceLevels, setPriceLevels] = useState<PriceLevel[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingGst, setEditingGst] = useState<GstRegistration | null>(null);
  const [deletingGstId, setDeletingGstId] = useState<string | null>(null);
  const [msmeHistoryNote, setMsmeHistoryNote] = useState("");
  const [msmeEffectiveFrom, setMsmeEffectiveFrom] = useState("");
  const [creditDaysHistoryNote, setCreditDaysHistoryNote] = useState("");
  const [creditDaysEffectiveFrom, setCreditDaysEffectiveFrom] = useState("");
  const [priceDraft, setPriceDraft] = useState({
    name: "",
    description: "",
    isDefault: "false" as YesNo,
  });
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [priceBusy, setPriceBusy] = useState(false);

  const loadAll = async () => {
    const [featuresRes, statutoryRes, gstRes, priceRes] = await Promise.all([
      apiClient.get<{ ok: boolean; features: CompanyFeatures }>(
        API.COMPANY_FEATURES,
        API_ERRORS.COMPANY_FEATURES_LOAD
      ),
      apiClient.get<{
        ok: boolean;
        statutory: StatutoryState;
        msmeHistory: MsmeHistoryEntry[];
        creditDaysHistory: CreditDaysHistoryEntry[];
      }>(API.COMPANY_STATUTORY, API_ERRORS.COMPANY_STATUTORY_LOAD),
      apiClient.get<{ ok: boolean; registrations: GstRegistration[] }>(
        API.COMPANY_GST_REGISTRATIONS,
        API_ERRORS.COMPANY_GST_LOAD
      ),
      apiClient.get<{ ok: boolean; priceLevels: PriceLevel[] }>(
        API.COMPANY_PRICE_LEVELS,
        API_ERRORS.COMPANY_PRICE_LEVELS_LOAD
      ),
    ]);
    setFeatures(featuresRes.features);
    setStatutory({
      ...emptyStatutory,
      ...statutoryRes.statutory,
      gstRateDetails:
        statutoryRes.statutory.gstRateDetails ?? DEFAULT_GST_RATE_DETAILS,
      tdsDetails: statutoryRes.statutory.tdsDetails ?? DEFAULT_TDS_DETAILS,
      tcsDetails: statutoryRes.statutory.tcsDetails ?? DEFAULT_TCS_DETAILS,
      vatDetails: statutoryRes.statutory.vatDetails ?? DEFAULT_VAT_DETAILS,
      exciseDetails:
        statutoryRes.statutory.exciseDetails ?? DEFAULT_EXCISE_DETAILS,
      serviceTaxDetails:
        statutoryRes.statutory.serviceTaxDetails ?? DEFAULT_SERVICE_TAX_DETAILS,
    });
    setMsmeHistory(statutoryRes.msmeHistory ?? []);
    setCreditDaysHistory(statutoryRes.creditDaysHistory ?? []);
    setRegistrations(gstRes.registrations ?? []);
    setPriceLevels(priceRes.priceLevels ?? []);
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await loadAll();
      } catch (e) {
        if (mounted) toast.error(String(e));
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const saveStatutory = async (
    patch: Record<string, unknown>,
    successMessage = "Statutory details saved"
  ) => {
    if (!hasCompanyProfile) {
      toast.error("Create a company profile first (About tab).");
      return;
    }
    setSaving(true);
    try {
      const data = await apiClient.patch<{
        ok: boolean;
        statutory: StatutoryState | null;
        msmeHistory: MsmeHistoryEntry[];
        creditDaysHistory: CreditDaysHistoryEntry[];
      }>(API.COMPANY_STATUTORY, patch, API_ERRORS.COMPANY_STATUTORY_UPDATE);
      if (data.statutory) {
        setStatutory((prev) => ({
          ...prev,
          ...data.statutory,
          gstRateDetails:
            data.statutory!.gstRateDetails ?? prev.gstRateDetails,
          tdsDetails: data.statutory!.tdsDetails ?? prev.tdsDetails,
          tcsDetails: data.statutory!.tcsDetails ?? prev.tcsDetails,
          vatDetails: data.statutory!.vatDetails ?? prev.vatDetails,
          exciseDetails: data.statutory!.exciseDetails ?? prev.exciseDetails,
          serviceTaxDetails:
            data.statutory!.serviceTaxDetails ?? prev.serviceTaxDetails,
        }));
      }
      if (data.msmeHistory) setMsmeHistory(data.msmeHistory);
      if (data.creditDaysHistory) setCreditDaysHistory(data.creditDaysHistory);
      toast.success(successMessage);
    } catch (e) {
      toast.error(String(e));
    } finally {
      setSaving(false);
    }
  };

  const upsertRegistration = (reg: GstRegistration) => {
    setRegistrations((prev) => {
      const idx = prev.findIndex((r) => r.id === reg.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = reg;
        return reg.isPrimary === "true"
          ? next.map((r) =>
              r.id === reg.id ? r : { ...r, isPrimary: "false" as const }
            )
          : next;
      }
      return reg.isPrimary === "true"
        ? [...prev.map((r) => ({ ...r, isPrimary: "false" as const })), reg]
        : [...prev, reg];
    });
  };

  const handleDeleteGst = async (id: string) => {
    setDeletingGstId(id);
    try {
      await apiClient.delete(
        API.COMPANY_GST_REGISTRATION(id),
        API_ERRORS.COMPANY_GST_DELETE
      );
      setRegistrations((prev) => prev.filter((r) => r.id !== id));
      toast.success("GST registration removed");
    } catch (e) {
      toast.error(String(e));
    } finally {
      setDeletingGstId(null);
    }
  };

  const resetPriceDraft = () => {
    setEditingPriceId(null);
    setPriceDraft({ name: "", description: "", isDefault: "false" });
  };

  const savePriceLevel = async () => {
    if (!hasCompanyProfile) {
      toast.error("Create a company profile first (About tab).");
      return;
    }
    if (!priceDraft.name.trim()) {
      toast.error("Price level name is required");
      return;
    }
    setPriceBusy(true);
    try {
      const body = {
        name: priceDraft.name.trim(),
        description: priceDraft.description.trim() || null,
        isDefault: priceDraft.isDefault,
      };
      if (editingPriceId) {
        const data = await apiClient.patch<{
          ok: boolean;
          priceLevel: PriceLevel;
        }>(
          API.COMPANY_PRICE_LEVEL(editingPriceId),
          body,
          API_ERRORS.COMPANY_PRICE_LEVELS_UPDATE
        );
        if (data.priceLevel) {
          setPriceLevels((prev) =>
            prev
              .map((p) =>
                p.id === data.priceLevel.id
                  ? data.priceLevel
                  : data.priceLevel.isDefault === "true"
                    ? { ...p, isDefault: "false" as const }
                    : p
              )
              .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
          );
        }
        toast.success("Price level updated");
      } else {
        const data = await apiClient.post<{
          ok: boolean;
          priceLevel: PriceLevel;
        }>(API.COMPANY_PRICE_LEVELS, body, API_ERRORS.COMPANY_PRICE_LEVELS_CREATE);
        if (data.priceLevel) {
          setPriceLevels((prev) => {
            const next =
              data.priceLevel.isDefault === "true"
                ? prev.map((p) => ({ ...p, isDefault: "false" as const }))
                : [...prev];
            return [...next, data.priceLevel].sort(
              (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
            );
          });
        }
        toast.success("Price level added");
      }
      resetPriceDraft();
    } catch (e) {
      toast.error(String(e));
    } finally {
      setPriceBusy(false);
    }
  };

  const deletePriceLevel = async (id: string) => {
    setPriceBusy(true);
    try {
      await apiClient.delete(
        API.COMPANY_PRICE_LEVEL(id),
        API_ERRORS.COMPANY_PRICE_LEVELS_DELETE
      );
      setPriceLevels((prev) => prev.filter((p) => p.id !== id));
      if (editingPriceId === id) resetPriceDraft();
      toast.success("Price level removed");
    } catch (e) {
      toast.error(String(e));
    } finally {
      setPriceBusy(false);
    }
  };

  const toggleDetail = (id: DetailId) => {
    setActiveDetail((prev) => (prev === id ? null : id));
  };

  const disabled = !hasCompanyProfile || saving;

  const statutoryRows: ListRow[] = [
    ...(features.enableGst === "true"
      ? [
          {
            id: "gst-registration" as const,
            label: "GST Registration",
            valueExists: registrations.length > 0,
          },
        ]
      : []),
    ...(features.enableGst === "true" &&
    features.setAlterCompanyGstRateDetails === "true"
      ? [
          {
            id: "gst-rate-details" as const,
            label: "Company GST Details / Rates",
            valueExists: hasValueExists(statutory.gstRateDetails),
          },
        ]
      : []),
    ...(features.enableTds === "true"
      ? [
          {
            id: "tds" as const,
            label: "TDS Details",
            valueExists: hasValueExists(statutory.tdsDetails),
          },
        ]
      : []),
    ...(features.enableTcs === "true"
      ? [
          {
            id: "tcs" as const,
            label: "TCS Details",
            valueExists: hasValueExists(statutory.tcsDetails),
          },
        ]
      : []),
    ...(features.enableVat === "true"
      ? [
          {
            id: "vat" as const,
            label: "VAT Details",
            valueExists: hasValueExists(statutory.vatDetails),
          },
        ]
      : []),
    ...(features.enableExcise === "true"
      ? [
          {
            id: "excise" as const,
            label: "Excise Details",
            valueExists: hasValueExists(statutory.exciseDetails),
          },
        ]
      : []),
    ...(features.enableServiceTax === "true"
      ? [
          {
            id: "service-tax" as const,
            label: "Service Tax Details",
            valueExists: hasValueExists(statutory.serviceTaxDetails),
          },
        ]
      : []),
  ];

  const generalRows: ListRow[] = [
    {
      id: "pan-cin",
      label: "PAN/CIN Details",
      valueExists: hasValueExists(statutory.cinNumber),
    },
    {
      id: "msme",
      label: "MSME Registration Details",
      valueExists:
        hasValueExists(statutory.msmeRegistrationNumber) ||
        hasValueExists(statutory.msmeRegistrationType),
    },
    {
      id: "msme-history",
      label: "MSME Registration Details (History)",
      valueExists: msmeHistory.length > 0,
    },
    {
      id: "credit-days",
      label: "Credit Days Allowed for Micro & Small Parties",
      valueExists: hasValueExists(statutory.msmeCreditDays),
    },
    {
      id: "credit-days-history",
      label: "Credit Days (History)",
      valueExists: creditDaysHistory.length > 0,
    },
    ...(features.enableMultiplePriceLevels === "true"
      ? [
          {
            id: "price-levels" as const,
            label: "Price Levels",
            valueExists: priceLevels.length > 0,
          },
        ]
      : []),
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="rounded-md bg-muted p-2">
          <Shield className="h-5 w-5 text-muted-foreground" />
        </div>
        <div>
          <h3 className="text-base font-semibold">Statutory & tax identity</h3>
          <p className="text-sm text-muted-foreground">
            Maintain GST, TDS/TCS, MSME, and related compliance details as used
            by CAs for returns, audits, and MSME 45-day credit rules. Enable
            modules under Features to unlock their rows.
          </p>
        </div>
      </div>

      {!hasCompanyProfile && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Company profile required</AlertTitle>
          <AlertDescription>
            Save basic company details on the About tab before editing statutory
            information.
          </AlertDescription>
        </Alert>
      )}

      <section className="rounded-lg border overflow-hidden">
        <div className="border-b bg-muted/40 px-4 py-3">
          <h4 className="text-sm font-semibold tracking-wide">
            List of Company Details
          </h4>
          <p className="text-xs text-muted-foreground">
            Select a row to view or alter details (Tally-style).
          </p>
        </div>

        <DetailListSection
          title="Statutory Details"
          rows={statutoryRows}
          activeDetail={activeDetail}
          onSelect={toggleDetail}
        />
        <DetailListSection
          title="General Details"
          rows={generalRows}
          activeDetail={activeDetail}
          onSelect={toggleDetail}
        />
      </section>

      {activeDetail ? (
        <div className="rounded-lg border p-4 space-y-4">
          {activeDetail === "gst-registration" && (
            <GstRegistrationDetail
              registrations={registrations}
              hasCompanyProfile={hasCompanyProfile}
              deletingId={deletingGstId}
              onAdd={() => {
                setEditingGst(null);
                setDialogOpen(true);
              }}
              onEdit={(reg) => {
                setEditingGst(reg);
                setDialogOpen(true);
              }}
              onDelete={handleDeleteGst}
            />
          )}

          {activeDetail === "gst-rate-details" && (
            <GstRateDetailsForm
              value={statutory.gstRateDetails}
              disabled={disabled}
              saving={saving}
              onChange={(gstRateDetails) =>
                setStatutory((s) => ({ ...s, gstRateDetails }))
              }
              onSave={() =>
                saveStatutory(
                  { gstRateDetails: statutory.gstRateDetails },
                  "GST rate details saved"
                )
              }
            />
          )}

          {activeDetail === "tds" && (
            <TdsDetailsForm
              value={statutory.tdsDetails}
              disabled={disabled}
              saving={saving}
              onChange={(tdsDetails) =>
                setStatutory((s) => ({ ...s, tdsDetails }))
              }
              onSave={() =>
                saveStatutory(
                  { tdsDetails: statutory.tdsDetails },
                  "TDS details saved"
                )
              }
            />
          )}

          {activeDetail === "tcs" && (
            <TcsDetailsForm
              value={statutory.tcsDetails}
              disabled={disabled}
              saving={saving}
              onChange={(tcsDetails) =>
                setStatutory((s) => ({ ...s, tcsDetails }))
              }
              onSave={() =>
                saveStatutory(
                  { tcsDetails: statutory.tcsDetails },
                  "TCS details saved"
                )
              }
            />
          )}

          {activeDetail === "vat" && (
            <VatDetailsForm
              value={statutory.vatDetails}
              disabled={disabled}
              saving={saving}
              onChange={(vatDetails) =>
                setStatutory((s) => ({ ...s, vatDetails }))
              }
              onSave={() =>
                saveStatutory(
                  { vatDetails: statutory.vatDetails },
                  "VAT details saved"
                )
              }
            />
          )}

          {activeDetail === "excise" && (
            <ExciseDetailsForm
              value={statutory.exciseDetails}
              disabled={disabled}
              saving={saving}
              onChange={(exciseDetails) =>
                setStatutory((s) => ({ ...s, exciseDetails }))
              }
              onSave={() =>
                saveStatutory(
                  { exciseDetails: statutory.exciseDetails },
                  "Excise details saved"
                )
              }
            />
          )}

          {activeDetail === "service-tax" && (
            <ServiceTaxDetailsForm
              value={statutory.serviceTaxDetails}
              disabled={disabled}
              saving={saving}
              onChange={(serviceTaxDetails) =>
                setStatutory((s) => ({ ...s, serviceTaxDetails }))
              }
              onSave={() =>
                saveStatutory(
                  { serviceTaxDetails: statutory.serviceTaxDetails },
                  "Service tax details saved"
                )
              }
            />
          )}

          {activeDetail === "pan-cin" && (
            <DetailFormShell
              title="PAN/CIN Details"
              description="PAN is maintained on the About tab. Enter CIN here for ROC / MCA identity."
              saving={saving}
              disabled={!hasCompanyProfile}
              onSave={() =>
                saveStatutory(
                  { cinNumber: statutory.cinNumber },
                  "CIN details saved"
                )
              }
            >
              <Field
                label="CIN"
                value={statutory.cinNumber}
                disabled={disabled}
                maxLength={21}
                placeholder="L12345MH2020PLC123456"
                onChange={(v) =>
                  setStatutory((s) => ({
                    ...s,
                    cinNumber: v.toUpperCase(),
                  }))
                }
              />
            </DetailFormShell>
          )}

          {activeDetail === "msme" && (
            <DetailFormShell
              title="MSME Registration Details"
              description="Udyam / MSME classification. Changes are recorded in history."
              saving={saving}
              disabled={!hasCompanyProfile}
              onSave={() =>
                saveStatutory(
                  {
                    msmeRegistrationNumber: statutory.msmeRegistrationNumber,
                    msmeRegistrationType: statutory.msmeRegistrationType,
                    msmeHistoryNote: msmeHistoryNote || null,
                    msmeEffectiveFrom: msmeEffectiveFrom || null,
                  },
                  "MSME details saved"
                )
              }
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="MSME / Udyam number"
                  value={statutory.msmeRegistrationNumber}
                  disabled={disabled}
                  placeholder="UDYAM-XX-00-0000000"
                  onChange={(v) =>
                    setStatutory((s) => ({
                      ...s,
                      msmeRegistrationNumber: v,
                    }))
                  }
                />
                <div className="space-y-2">
                  <Label htmlFor="msmeRegistrationType">MSME type</Label>
                  <Select
                    value={statutory.msmeRegistrationType || "none"}
                    disabled={disabled}
                    onValueChange={(v) =>
                      setStatutory((s) => ({
                        ...s,
                        msmeRegistrationType: v === "none" ? "" : v,
                      }))
                    }
                  >
                    <SelectTrigger id="msmeRegistrationType" className="w-full">
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not set</SelectItem>
                      <SelectItem value="Micro">Micro</SelectItem>
                      <SelectItem value="Small">Small</SelectItem>
                      <SelectItem value="Medium">Medium</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Field
                  label="History note (optional)"
                  value={msmeHistoryNote}
                  disabled={disabled}
                  onChange={setMsmeHistoryNote}
                />
                <Field
                  label="Effective from (optional)"
                  value={msmeEffectiveFrom}
                  disabled={disabled}
                  type="date"
                  onChange={setMsmeEffectiveFrom}
                />
              </div>
            </DetailFormShell>
          )}

          {activeDetail === "msme-history" && (
            <HistoryTable
              title="MSME Registration Details (History)"
              empty="No MSME history yet."
              columns={["Number", "Type", "Effective from", "Notes", "Recorded"]}
              rows={msmeHistory.map((h) => [
                h.registrationNumber || "—",
                h.registrationType || "—",
                h.effectiveFrom,
                h.notes || "—",
                formatDateTime(h.createdAt),
              ])}
            />
          )}

          {activeDetail === "credit-days" && (
            <DetailFormShell
              title="Credit Days Allowed for Micro & Small Parties"
              description="Default 45 days under MSME delayed-payment rules. Changing this value creates a history entry."
              saving={saving}
              disabled={!hasCompanyProfile}
              onSave={() =>
                saveStatutory(
                  {
                    msmeCreditDays: statutory.msmeCreditDays,
                    creditDaysHistoryNote: creditDaysHistoryNote || null,
                    creditDaysEffectiveFrom: creditDaysEffectiveFrom || null,
                  },
                  "Credit days saved"
                )
              }
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Credit days"
                  value={String(statutory.msmeCreditDays)}
                  disabled={disabled}
                  type="number"
                  onChange={(v) =>
                    setStatutory((s) => ({
                      ...s,
                      msmeCreditDays: Number(v) || 0,
                    }))
                  }
                />
                <Field
                  label="History note (optional)"
                  value={creditDaysHistoryNote}
                  disabled={disabled}
                  onChange={setCreditDaysHistoryNote}
                />
                <Field
                  label="Effective from (optional)"
                  value={creditDaysEffectiveFrom}
                  disabled={disabled}
                  type="date"
                  onChange={setCreditDaysEffectiveFrom}
                />
              </div>
            </DetailFormShell>
          )}

          {activeDetail === "credit-days-history" && (
            <HistoryTable
              title="Credit Days (History)"
              empty="No credit-days history yet."
              columns={["Credit days", "Effective from", "Notes", "Recorded"]}
              rows={creditDaysHistory.map((h) => [
                String(h.creditDays),
                h.effectiveFrom,
                h.notes || "—",
                formatDateTime(h.createdAt),
              ])}
            />
          )}

          {activeDetail === "price-levels" && (
            <PriceLevelsDetail
              levels={priceLevels}
              draft={priceDraft}
              editingId={editingPriceId}
              busy={priceBusy}
              hasCompanyProfile={hasCompanyProfile}
              onDraftChange={setPriceDraft}
              onEdit={(level) => {
                setEditingPriceId(level.id);
                setPriceDraft({
                  name: level.name,
                  description: level.description ?? "",
                  isDefault: level.isDefault,
                });
              }}
              onCancelEdit={resetPriceDraft}
              onSave={savePriceLevel}
              onDelete={deletePriceLevel}
            />
          )}
        </div>
      ) : null}

      <GstRegistrationDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        initial={editingGst}
        onSaved={(reg) => {
          upsertRegistration(reg);
          setEditingGst(null);
        }}
      />
    </div>
  );
}

function DetailListSection({
  title,
  rows,
  activeDetail,
  onSelect,
}: {
  title: string;
  rows: ListRow[];
  activeDetail: DetailId | null;
  onSelect: (id: DetailId) => void;
}) {
  if (rows.length === 0) {
    return (
      <div className="border-b last:border-b-0">
        <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground bg-muted/20">
          {title}
        </div>
        <p className="px-4 py-3 text-sm text-muted-foreground">
          No items enabled for this section. Turn on modules under Features.
        </p>
      </div>
    );
  }

  return (
    <div className="border-b last:border-b-0">
      <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground bg-muted/20">
        {title}
      </div>
      <ul>
        {rows.map((row) => {
          const selected = activeDetail === row.id;
          return (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => onSelect(row.id)}
                className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left text-sm border-t transition-colors ${
                  selected
                    ? "bg-primary/10 text-foreground"
                    : "hover:bg-muted/50"
                }`}
              >
                <span>{row.label}</span>
                {row.valueExists ? (
                  <Badge variant="secondary" className="shrink-0">
                    Value exists
                  </Badge>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function formatDateTime(value: string) {
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

function Field({
  label,
  value,
  onChange,
  disabled,
  type = "text",
  maxLength,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  type?: string;
  maxLength?: number;
  placeholder?: string;
}) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        disabled={disabled}
        maxLength={maxLength}
        placeholder={placeholder}
        min={type === "number" ? 0 : undefined}
        max={type === "number" ? 365 : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function DetailFormShell({
  title,
  description,
  children,
  saving,
  disabled,
  onSave,
  saveLabel = "Save",
}: {
  title: string;
  description?: string;
  children: ReactNode;
  saving: boolean;
  disabled: boolean;
  onSave: () => void;
  saveLabel?: string;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-semibold">{title}</h4>
        {description ? (
          <p className="text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children}
      <div className="flex justify-end">
        <Button
          type="button"
          loading={saving}
          loadingText="Saving…"
          disabled={disabled}
          onClick={onSave}
        >
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}

function HistoryTable({
  title,
  empty,
  columns,
  rows,
}: {
  title: string;
  empty: string;
  columns: string[];
  rows: string[][];
}) {
  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold">{title}</h4>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center border border-dashed rounded-md">
          {empty}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                {columns.map((col) => (
                  <th key={col} className="px-3 py-2 font-medium">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i} className="border-t">
                  {row.map((cell, j) => (
                    <td key={j} className="px-3 py-2 align-top">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function GstRegistrationDetail({
  registrations,
  hasCompanyProfile,
  deletingId,
  onAdd,
  onEdit,
  onDelete,
}: {
  registrations: GstRegistration[];
  hasCompanyProfile: boolean;
  deletingId: string | null;
  onAdd: () => void;
  onEdit: (reg: GstRegistration) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold">GST Registration</h4>
          <p className="text-xs text-muted-foreground">
            Multiple GSTINs (multi-state / SEZ). Primary syncs to the GSTIN on
            About.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={!hasCompanyProfile}
          onClick={onAdd}
        >
          <Plus className="h-4 w-4 mr-1" />
          Add
        </Button>
      </div>

      {registrations.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center border border-dashed rounded-md">
          No GST registrations yet.
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {registrations.map((reg) => (
            <li
              key={reg.id}
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-3 py-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-sm">
                    {reg.gstin || "GSTIN not set"}
                  </span>
                  {reg.isPrimary === "true" && (
                    <Badge variant="default">Primary</Badge>
                  )}
                  <Badge variant="outline">{reg.registrationStatus}</Badge>
                  <Badge variant="secondary">{reg.registrationType}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {reg.state} · GSTR-1 {reg.gstr1Periodicity}
                  {reg.eWayBillApplicable === "true" ? " · e-Way Bill" : ""}
                  {reg.eInvoiceApplicable === "true" ? " · e-Invoice" : ""}
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onEdit(reg)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={deletingId === reg.id}
                  onClick={() => onDelete(reg.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function GstRateDetailsForm({
  value,
  disabled,
  saving,
  onChange,
  onSave,
}: {
  value: GstRateDetails;
  disabled: boolean;
  saving: boolean;
  onChange: (next: GstRateDetails) => void;
  onSave: () => void;
}) {
  return (
    <DetailFormShell
      title="Company GST Details / Rates"
      description="Reverse charge, LUT/Bond, e-commerce operator, and company-level GST rates."
      saving={saving}
      disabled={disabled}
      onSave={onSave}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <YesNoField
          id="gst-reverse"
          label="Reverse charge applicable"
          value={value.reverseChargeApplicable}
          onChange={(v) => onChange({ ...value, reverseChargeApplicable: v })}
          disabled={disabled}
        />
        <YesNoField
          id="gst-lut"
          label="LUT / Bond applicable"
          value={value.lutBondApplicable}
          onChange={(v) => onChange({ ...value, lutBondApplicable: v })}
          disabled={disabled}
        />
        <YesNoField
          id="gst-ecom"
          label="e-Commerce operator"
          value={value.eCommerceOperator}
          onChange={(v) => onChange({ ...value, eCommerceOperator: v })}
          disabled={disabled}
        />
      </div>
      <LineItemsEditor<TaxRateLine>
        title="GST rates"
        description="Name, HSN/SAC, rate, tax type, and applicable from."
        items={value.rates}
        disabled={disabled}
        columns={[
          { key: "name", label: "Name", placeholder: "Goods / services" },
          { key: "hsnSac", label: "HSN / SAC" },
          { key: "rate", label: "Rate %", placeholder: "18" },
          { key: "taxType", label: "Tax type", placeholder: "IGST" },
          { key: "applicableFrom", label: "Applicable from", type: "date" },
        ]}
        createEmpty={() => ({
          id: newLineId(),
          name: "",
          hsnSac: "",
          rate: "",
          taxType: "IGST",
          applicableFrom: null,
        })}
        onChange={(rates) => onChange({ ...value, rates })}
      />
    </DetailFormShell>
  );
}

function TdsDetailsForm({
  value,
  disabled,
  saving,
  onChange,
  onSave,
}: {
  value: TdsDetails;
  disabled: boolean;
  saving: boolean;
  onChange: (next: TdsDetails) => void;
  onSave: () => void;
}) {
  return (
    <DetailFormShell
      title="TDS Details"
      description="Deductor TAN and person responsible for TDS returns."
      saving={saving}
      disabled={disabled}
      onSave={onSave}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="TAN registration number"
          value={value.tanRegistrationNumber}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, tanRegistrationNumber: v })}
        />
        <Field
          label="TAN"
          value={value.tan}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, tan: v.toUpperCase() })}
        />
        <Field
          label="Deductor type"
          value={value.deductorType}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, deductorType: v })}
        />
        <Field
          label="Deductor branch / division"
          value={value.deductorBranch}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, deductorBranch: v })}
        />
        <YesNoField
          id="tds-person"
          label="Set/alter details of person responsible"
          value={value.personResponsibleEnabled}
          onChange={(v) =>
            onChange({ ...value, personResponsibleEnabled: v })
          }
          disabled={disabled}
        />
        <YesNoField
          id="tds-ignore"
          label="Ignore IT exemption limit for TDS deduction"
          value={value.ignoreItExemptionLimit}
          onChange={(v) => onChange({ ...value, ignoreItExemptionLimit: v })}
          disabled={disabled}
        />
        <YesNoField
          id="tds-stock"
          label="Activate TDS for stock items"
          value={value.activateForStockItems}
          onChange={(v) => onChange({ ...value, activateForStockItems: v })}
          disabled={disabled}
        />
      </div>
      {value.personResponsibleEnabled === "true" && (
        <PersonResponsibleFields
          idPrefix="tds-pr"
          value={value.personResponsible}
          disabled={disabled}
          onChange={(personResponsible) =>
            onChange({ ...value, personResponsible })
          }
        />
      )}
    </DetailFormShell>
  );
}

function TcsDetailsForm({
  value,
  disabled,
  saving,
  onChange,
  onSave,
}: {
  value: TcsDetails;
  disabled: boolean;
  saving: boolean;
  onChange: (next: TcsDetails) => void;
  onSave: () => void;
}) {
  return (
    <DetailFormShell
      title="TCS Details"
      description="Collector TAN and person responsible for TCS returns."
      saving={saving}
      disabled={disabled}
      onSave={onSave}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="TAN registration number"
          value={value.tanRegistrationNumber}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, tanRegistrationNumber: v })}
        />
        <Field
          label="TAN"
          value={value.tan}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, tan: v.toUpperCase() })}
        />
        <Field
          label="Collector type"
          value={value.collectorType}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, collectorType: v })}
        />
        <Field
          label="Collector branch / division"
          value={value.collectorBranch}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, collectorBranch: v })}
        />
        <YesNoField
          id="tcs-person"
          label="Set/alter details of person responsible"
          value={value.personResponsibleEnabled}
          onChange={(v) =>
            onChange({ ...value, personResponsibleEnabled: v })
          }
          disabled={disabled}
        />
        <YesNoField
          id="tcs-ignore"
          label="Ignore IT exemption limit"
          value={value.ignoreItExemptionLimit}
          onChange={(v) => onChange({ ...value, ignoreItExemptionLimit: v })}
          disabled={disabled}
        />
      </div>
      {value.personResponsibleEnabled === "true" && (
        <PersonResponsibleFields
          idPrefix="tcs-pr"
          value={value.personResponsible}
          disabled={disabled}
          onChange={(personResponsible) =>
            onChange({ ...value, personResponsible })
          }
        />
      )}
    </DetailFormShell>
  );
}

function VatDetailsForm({
  value,
  disabled,
  saving,
  onChange,
  onSave,
}: {
  value: VatDetails;
  disabled: boolean;
  saving: boolean;
  onChange: (next: VatDetails) => void;
  onSave: () => void;
}) {
  return (
    <DetailFormShell
      title="VAT Details"
      saving={saving}
      disabled={disabled}
      onSave={onSave}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>State</Label>
          <Select
            value={value.state || "none"}
            disabled={disabled}
            onValueChange={(v) =>
              onChange({ ...value, state: v === "none" ? "" : v })
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select state" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Not set</SelectItem>
              {INDIAN_STATES.map((state) => (
                <SelectItem key={state} value={state}>
                  {state}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Field
          label="TIN"
          value={value.tin}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, tin: v })}
        />
        <Field
          label="Interstate sales tax number"
          value={value.interstateSalesTaxNumber}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, interstateSalesTaxNumber: v })}
        />
        <YesNoField
          id="vat-rate"
          label="Set/alter tax/rate details"
          value={value.setAlterTaxRateDetails}
          onChange={(v) => onChange({ ...value, setAlterTaxRateDetails: v })}
          disabled={disabled}
        />
        <YesNoField
          id="vat-masters"
          label="Define VAT commodity and tax details as masters"
          value={value.defineVatCommodityAsMasters}
          onChange={(v) =>
            onChange({ ...value, defineVatCommodityAsMasters: v })
          }
          disabled={disabled}
        />
        <Field
          label="Deactivate from"
          value={value.deactivateFrom ?? ""}
          disabled={disabled}
          type="date"
          onChange={(v) => onChange({ ...value, deactivateFrom: v || null })}
        />
      </div>
      {value.setAlterTaxRateDetails === "true" && (
        <LineItemsEditor<CommodityRateLine>
          title="Tax / rate details"
          items={value.taxRates}
          disabled={disabled}
          columns={[
            { key: "commodity", label: "Commodity" },
            { key: "rate", label: "Rate %" },
            { key: "applicableFrom", label: "Applicable from", type: "date" },
          ]}
          createEmpty={() => ({
            id: newLineId(),
            commodity: "",
            rate: "",
            applicableFrom: null,
          })}
          onChange={(taxRates) => onChange({ ...value, taxRates })}
        />
      )}
      {value.defineVatCommodityAsMasters === "true" && (
        <LineItemsEditor<CommodityRateLine>
          title="VAT commodities as masters"
          items={value.commoditiesAsMasters}
          disabled={disabled}
          columns={[
            { key: "commodity", label: "Commodity" },
            { key: "rate", label: "Rate %" },
            { key: "applicableFrom", label: "Applicable from", type: "date" },
          ]}
          createEmpty={() => ({
            id: newLineId(),
            commodity: "",
            rate: "",
            applicableFrom: null,
          })}
          onChange={(commoditiesAsMasters) =>
            onChange({ ...value, commoditiesAsMasters })
          }
        />
      )}
    </DetailFormShell>
  );
}

function ExciseDetailsForm({
  value,
  disabled,
  saving,
  onChange,
  onSave,
}: {
  value: ExciseDetails;
  disabled: boolean;
  saving: boolean;
  onChange: (next: ExciseDetails) => void;
  onSave: () => void;
}) {
  return (
    <DetailFormShell
      title="Excise Details"
      saving={saving}
      disabled={disabled}
      onSave={onSave}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Unit name"
          value={value.unitName}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, unitName: v })}
        />
        <Field
          label="ECC number"
          value={value.eccNumber}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, eccNumber: v })}
        />
        <div className="sm:col-span-2 space-y-2">
          <Label htmlFor="excise-address">Address</Label>
          <Input
            id="excise-address"
            value={value.address}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, address: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label>State</Label>
          <Select
            value={value.state || "none"}
            disabled={disabled}
            onValueChange={(v) =>
              onChange({ ...value, state: v === "none" ? "" : v })
            }
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select state" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Not set</SelectItem>
              {INDIAN_STATES.map((state) => (
                <SelectItem key={state} value={state}>
                  {state}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Field
          label="Pincode"
          value={value.pincode}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, pincode: v })}
        />
        <Field
          label="Telephone"
          value={value.telephone}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, telephone: v })}
        />
        <Field
          label="Registration type"
          value={value.registrationType}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, registrationType: v })}
        />
        <YesNoField
          id="excise-tariff"
          label="Set/alter excise tariff details"
          value={value.setAlterTariffDetails}
          onChange={(v) => onChange({ ...value, setAlterTariffDetails: v })}
          disabled={disabled}
        />
        <YesNoField
          id="excise-masters"
          label="Define excise tariff and duty details as masters"
          value={value.defineTariffAsMasters}
          onChange={(v) => onChange({ ...value, defineTariffAsMasters: v })}
          disabled={disabled}
        />
        <Field
          label="Deactivate from"
          value={value.deactivateFrom ?? ""}
          disabled={disabled}
          type="date"
          onChange={(v) => onChange({ ...value, deactivateFrom: v || null })}
        />
      </div>
      {value.setAlterTariffDetails === "true" && (
        <LineItemsEditor<ExciseTariffLine>
          title="Excise tariff details"
          items={value.tariffs}
          disabled={disabled}
          columns={[
            { key: "chapter", label: "Chapter" },
            { key: "heading", label: "Heading" },
            { key: "tariffName", label: "Tariff name" },
            { key: "dutyRate", label: "Duty rate" },
          ]}
          createEmpty={() => ({
            id: newLineId(),
            chapter: "",
            heading: "",
            tariffName: "",
            dutyRate: "",
          })}
          onChange={(tariffs) => onChange({ ...value, tariffs })}
        />
      )}
      {value.defineTariffAsMasters === "true" && (
        <LineItemsEditor<ExciseTariffLine>
          title="Excise tariffs as masters"
          items={value.tariffsAsMasters}
          disabled={disabled}
          columns={[
            { key: "chapter", label: "Chapter" },
            { key: "heading", label: "Heading" },
            { key: "tariffName", label: "Tariff name" },
            { key: "dutyRate", label: "Duty rate" },
          ]}
          createEmpty={() => ({
            id: newLineId(),
            chapter: "",
            heading: "",
            tariffName: "",
            dutyRate: "",
          })}
          onChange={(tariffsAsMasters) =>
            onChange({ ...value, tariffsAsMasters })
          }
        />
      )}
    </DetailFormShell>
  );
}

function ServiceTaxDetailsForm({
  value,
  disabled,
  saving,
  onChange,
  onSave,
}: {
  value: ServiceTaxDetails;
  disabled: boolean;
  saving: boolean;
  onChange: (next: ServiceTaxDetails) => void;
  onSave: () => void;
}) {
  return (
    <DetailFormShell
      title="Service Tax Details"
      saving={saving}
      disabled={disabled}
      onSave={onSave}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Service tax registration number"
          value={value.registrationNumber}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, registrationNumber: v })}
        />
        <Field
          label="Type of organisation"
          value={value.organisationType}
          disabled={disabled}
          onChange={(v) => onChange({ ...value, organisationType: v })}
        />
        <YesNoField
          id="st-alter"
          label="Set/alter service tax details"
          value={value.setAlterServiceTaxDetails}
          onChange={(v) =>
            onChange({ ...value, setAlterServiceTaxDetails: v })
          }
          disabled={disabled}
        />
        <YesNoField
          id="st-masters"
          label="Define service category and tax details as masters"
          value={value.defineCategoryAsMasters}
          onChange={(v) => onChange({ ...value, defineCategoryAsMasters: v })}
          disabled={disabled}
        />
        <YesNoField
          id="st-reverse"
          label="Is reverse charge applicable"
          value={value.reverseChargeApplicable}
          onChange={(v) => onChange({ ...value, reverseChargeApplicable: v })}
          disabled={disabled}
        />
        <Field
          label="Deactivate from"
          value={value.deactivateFrom ?? ""}
          disabled={disabled}
          type="date"
          onChange={(v) => onChange({ ...value, deactivateFrom: v || null })}
        />
      </div>
      {value.setAlterServiceTaxDetails === "true" && (
        <LineItemsEditor<ServiceCategoryLine>
          title="Service tax categories"
          items={value.categories}
          disabled={disabled}
          columns={[
            { key: "categoryName", label: "Category" },
            { key: "rate", label: "Rate %" },
            { key: "abatement", label: "Abatement %" },
          ]}
          createEmpty={() => ({
            id: newLineId(),
            categoryName: "",
            rate: "",
            abatement: "",
          })}
          onChange={(categories) => onChange({ ...value, categories })}
        />
      )}
      {value.defineCategoryAsMasters === "true" && (
        <LineItemsEditor<ServiceCategoryLine>
          title="Service categories as masters"
          items={value.categoriesAsMasters}
          disabled={disabled}
          columns={[
            { key: "categoryName", label: "Category" },
            { key: "rate", label: "Rate %" },
            { key: "abatement", label: "Abatement %" },
          ]}
          createEmpty={() => ({
            id: newLineId(),
            categoryName: "",
            rate: "",
            abatement: "",
          })}
          onChange={(categoriesAsMasters) =>
            onChange({ ...value, categoriesAsMasters })
          }
        />
      )}
      {value.reverseChargeApplicable === "true" && (
        <LineItemsEditor<ServiceCategoryLine>
          title="Reverse charge categories"
          items={value.reverseChargeCategories}
          disabled={disabled}
          columns={[
            { key: "categoryName", label: "Category" },
            { key: "rate", label: "Rate %" },
            { key: "abatement", label: "Abatement %" },
          ]}
          createEmpty={() => ({
            id: newLineId(),
            categoryName: "",
            rate: "",
            abatement: "",
          })}
          onChange={(reverseChargeCategories) =>
            onChange({ ...value, reverseChargeCategories })
          }
        />
      )}
    </DetailFormShell>
  );
}

function PriceLevelsDetail({
  levels,
  draft,
  editingId,
  busy,
  hasCompanyProfile,
  onDraftChange,
  onEdit,
  onCancelEdit,
  onSave,
  onDelete,
}: {
  levels: PriceLevel[];
  draft: { name: string; description: string; isDefault: YesNo };
  editingId: string | null;
  busy: boolean;
  hasCompanyProfile: boolean;
  onDraftChange: (next: {
    name: string;
    description: string;
    isDefault: YesNo;
  }) => void;
  onEdit: (level: PriceLevel) => void;
  onCancelEdit: () => void;
  onSave: () => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-semibold">Price Levels</h4>
        <p className="text-xs text-muted-foreground">
          Multiple selling price lists (wholesale, retail, etc.).
        </p>
      </div>

      {levels.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center border border-dashed rounded-md">
          No price levels yet.
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {levels.map((level) => (
            <li
              key={level.id}
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-3 py-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-sm">{level.name}</span>
                  {level.isDefault === "true" && (
                    <Badge variant="default">Default</Badge>
                  )}
                </div>
                {level.description ? (
                  <p className="text-xs text-muted-foreground">
                    {level.description}
                  </p>
                ) : null}
              </div>
              <div className="flex gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => onEdit(level)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => onDelete(level.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="rounded-md border p-3 space-y-3">
        <p className="text-sm font-medium">
          {editingId ? "Edit price level" : "Add price level"}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Name"
            value={draft.name}
            disabled={!hasCompanyProfile || busy}
            onChange={(name) => onDraftChange({ ...draft, name })}
          />
          <Field
            label="Description"
            value={draft.description}
            disabled={!hasCompanyProfile || busy}
            onChange={(description) =>
              onDraftChange({ ...draft, description })
            }
          />
          <YesNoField
            id="price-default"
            label="Default price level"
            value={draft.isDefault}
            disabled={!hasCompanyProfile || busy}
            onChange={(isDefault) => onDraftChange({ ...draft, isDefault })}
          />
        </div>
        <div className="flex justify-end gap-2">
          {editingId ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onCancelEdit}
            >
              Cancel
            </Button>
          ) : null}
          <Button
            type="button"
            loading={busy}
            loadingText="Saving…"
            disabled={!hasCompanyProfile}
            onClick={onSave}
          >
            {editingId ? "Update" : "Add"}
          </Button>
        </div>
      </div>
    </div>
  );
}
