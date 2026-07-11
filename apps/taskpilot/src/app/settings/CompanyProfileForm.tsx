"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSearchParams, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button"
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { StickyFormLayout, FormActions } from "@/components/ui/sticky-form-layout";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Building2,
  Plus,
  Trash2,
  Edit,
  MapPin,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  ShieldAlert,
  Clock3,
  Lock,
  Contact,
  Network,
  AlertTriangle,
} from "lucide-react";
import {
  companyProfileSchema,
  companyProfileFormDefaults,
  getInitials,
  type CompanyProfileFormValues,
  type CompanyProfileData,
} from "@/lib/validations";
import {
  CompanyIdentityVerificationDetails,
  CompanyIdentityVerificationSummary,
} from "@/lib/identity/types";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { API_ERRORS } from "@/lib/constants";
import { useWorkspaces, useOrganization } from "@/lib/hooks/useWorkspaces";
import {
  useOfficeBranches,
  useCreateOffice,
  useUpdateOffice,
  useDeleteOffice,
  type Office,
  type OfficeContact,
} from "@/lib/hooks/useOfficeBranches";

interface OfficeFormData {
  name: string;
  address: string;
  phone: string;
  email: string;
}

const emptyIdentitySummary: CompanyIdentityVerificationSummary = {
  status: "unverified",
  provider: null,
  reference: null,
  verifiedAt: null,
  verifiedName: null,
  verifiedTradeName: null,
  verifiedAddress: null,
  verifiedDocumentType: null,
};

const emptyIdentityDetails: CompanyIdentityVerificationDetails = {
  tradeName: null,
  constitutionOfBusiness: null,
  taxPayerType: null,
  companyStatus: null,
  registrationDate: null,
  jurisdiction: null,
  principalAddress: null,
};

const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][A-Z][0-9A-Z]$/;

const COMPANY_TABS = [
  { value: "about", label: "About", icon: Building2 },
  { value: "contact", label: "Contact & Address", icon: Contact },
  { value: "subsidiaries", label: "Subsidiaries", icon: Network },
  { value: "branches", label: "Branch Offices", icon: MapPin },
] as const;
type CompanyTab = (typeof COMPANY_TABS)[number]["value"];
const COMPANY_TAB_VALUES = COMPANY_TABS.map((t) => t.value) as readonly CompanyTab[];

type VerifyGstResponse = {
  ok: boolean;
  error?: string;
  identityVerification: CompanyIdentityVerificationSummary | null;
  identityVerificationDetails: CompanyIdentityVerificationDetails | null;
  companyName: string | null;
  tradeName: string | null;
  address: string | null;
  gstNumber: string | null;
};

function formatVerificationDate(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString();
}

/**
 * Best-effort localisation of GST registration date strings that can come
 * back from Setu in DD/MM/YYYY or YYYY-MM-DD.  If we can't parse it, we
 * fall back to the raw value.
 */
function formatRegistrationDate(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const ddmmyyyy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (ddmmyyyy) {
    const [, d, m, y] = ddmmyyyy;
    const parsed = new Date(`${y}-${m}-${d}`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString();
    }
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString();
  }
  return trimmed;
}

function getVerificationBadgeVariant(
  status: CompanyIdentityVerificationSummary["status"]
) {
  switch (status) {
    case "verified":
      return "default";
    case "failed":
      return "destructive";
    case "pending":
      return "secondary";
    default:
      return "outline";
  }
}

function getVerificationLabel(
  status: CompanyIdentityVerificationSummary["status"]
) {
  switch (status) {
    case "verified":
      return "Verified";
    case "pending":
      return "Verifying";
    case "failed":
      return "Verification failed";
    default:
      return "Not verified";
  }
}

/**
 * Rough company-profile completeness (0–100) based on filled fields +
 * identity verification + at least one branch office configured.
 */
function computeCompleteness(
  values: CompanyProfileFormValues,
  isVerified: boolean,
  officeCount: number
): number {
  const fields: Array<string | null | undefined> = [
    values.logoUrl,
    values.tagline,
    values.panNumber,
    values.businessType,
    values.companyEmail,
    values.companyPhone,
    values.website,
    values.billingAddress,
    values.shippingAddress,
  ];
  const filled = fields.filter(
    (v) => typeof v === "string" && v.trim().length > 0
  ).length;
  const verificationWeight = isVerified ? 4 : 0;
  const branchWeight = officeCount > 0 ? 2 : 0;
  const total = fields.length + 4 + 2;
  return Math.round(
    ((filled + verificationWeight + branchWeight) / total) * 100
  );
}

// ============================================================================
// Wizard Return Banner
// ============================================================================

function WizardReturnBanner({
  orgId,
  onDismiss,
}: {
  orgId: string;
  onDismiss: () => void;
}) {
  const router = useRouter();
  const { data: orgData } = useOrganization(orgId);
  const hasCompletedProfile = orgData?.organization?.hasCompletedProfile || false;

  const handleCompleteSetup = () => {
    router.push(`/settings/organization/setup?step=complete`);
  };

  const handleBackToWizard = () => {
    router.push(`/settings/organization/setup?step=profile`);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-6"
    >
      <Alert className="border-primary/50 bg-primary/5">
        <CheckCircle2 className="h-4 w-4 text-primary" />
        <AlertTitle className="text-primary">Setup Wizard in Progress</AlertTitle>
        <AlertDescription className="mt-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-sm">
              {hasCompletedProfile ? (
                <>Your company profile is complete. Ready to finish the setup?</>
              ) : (
                <>Complete your company profile or skip to finish the setup wizard.</>
              )}
            </div>
            <div className="flex gap-2 flex-shrink-0">
              <Button variant="ghost" size="sm" onClick={onDismiss}>
                Stay Here
              </Button>
              {hasCompletedProfile ? (
                <Button size="sm" onClick={handleCompleteSetup}>
                  Complete Setup
                  <ArrowRight className="ml-1 h-3 w-3" />
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={handleBackToWizard}>
                  <ArrowLeft className="mr-1 h-3 w-3" />
                  Back to Wizard
                </Button>
              )}
            </div>
          </div>
        </AlertDescription>
      </Alert>
    </motion.div>
  );
}

// ============================================================================
// Main Form Component
// ============================================================================

export default function CompanyProfileForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [loading, setLoading] = useState<boolean>(true);
  const [logoPreview, setLogoPreview] = useState<string>("");
  const [showWizardBanner, setShowWizardBanner] = useState(false);
  const [isStartingVerification, setIsStartingVerification] =
    useState<boolean>(false);
  const [isReVerifying, setIsReVerifying] = useState<boolean>(false);
  const [verifiedName, setVerifiedName] = useState<string>("");
  const [identityVerification, setIdentityVerification] =
    useState<CompanyIdentityVerificationSummary>(emptyIdentitySummary);
  const [identityVerificationDetails, setIdentityVerificationDetails] =
    useState<CompanyIdentityVerificationDetails>(emptyIdentityDetails);
  const [verificationError, setVerificationError] = useState<string | null>(
    null
  );

  const [editingOffice, setEditingOffice] = useState<Office | null>(null);
  const [isAddingOffice, setIsAddingOffice] = useState<boolean>(false);
  const [officeFormData, setOfficeFormData] = useState<OfficeFormData>({
    name: "",
    address: "",
    phone: "",
    email: "",
  });
  const [officePendingDelete, setOfficePendingDelete] = useState<Office | null>(
    null
  );
  const [confirmCancelOpen, setConfirmCancelOpen] = useState<boolean>(false);

  const { data: workspaceData } = useWorkspaces();
  const workspaces = workspaceData?.workspaces || [];
  const activeWorkspace = workspaces.find(
    (w) => w.id === workspaceData?.activeWorkspaceId
  );
  const orgId = activeWorkspace?.orgId || "";

  useEffect(() => {
    const fromWizard = searchParams.get("from") === "wizard";
    if (fromWizard) setShowWizardBanner(true);
  }, [searchParams]);

  const { data: offices = [], isLoading: officesLoading } =
    useOfficeBranches(orgId);
  const createOffice = useCreateOffice(orgId);
  const updateOffice = useUpdateOffice(orgId, editingOffice?.id || "");
  const deleteOffice = useDeleteOffice(orgId);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CompanyProfileFormValues>({
    resolver: zodResolver(companyProfileSchema),
    defaultValues: companyProfileFormDefaults,
  });

  const {
    fields: subsidiaryFields,
    append: appendSubsidiary,
    remove: removeSubsidiary,
  } = useFieldArray({
    control,
    name: "subsidiaryInfo",
  });

  const watchedLogoUrl = watch("logoUrl");
  const watchedCompanyName = watch("companyName");
  const watchedGstin = watch("gstNumber");
  const watchedValues = watch();

  const gstinIsValid = GSTIN_REGEX.test(
    (watchedGstin ?? "").trim().toUpperCase()
  );
  const isVerified = identityVerification.status === "verified";
  const showIdentityInput = !isVerified || isReVerifying;
  const headerName =
    verifiedName ||
    (watchedCompanyName && watchedCompanyName.trim().length > 0
      ? watchedCompanyName
      : "Unverified company");
  const completeness = useMemo(
    () => computeCompleteness(watchedValues, isVerified, offices.length),
    [watchedValues, isVerified, offices.length]
  );

  // ---- URL-synced tab state ---------------------------------------------
  const rawTab = searchParams.get("tab");
  const activeTab: CompanyTab =
    rawTab && (COMPANY_TAB_VALUES as readonly string[]).includes(rawTab)
      ? (rawTab as CompanyTab)
      : "about";

  const handleTabChange = useCallback(
    (next: string) => {
      const params = new URLSearchParams(Array.from(searchParams.entries()));
      if (next === "about") {
        params.delete("tab");
      } else {
        params.set("tab", next);
      }
      const query = params.toString();
      router.replace(query ? `?${query}` : "?", { scroll: false });
    },
    [router, searchParams]
  );

  useEffect(() => {
    if (watchedLogoUrl && /^https?:\/\/.+/.test(watchedLogoUrl)) {
      setLogoPreview(watchedLogoUrl);
    } else {
      setLogoPreview("");
    }
  }, [watchedLogoUrl]);

  const applyProfile = (profile: CompanyProfileData) => {
    setIdentityVerification(
      profile.identityVerification ?? emptyIdentitySummary
    );
    setIdentityVerificationDetails(
      profile.identityVerificationDetails ?? emptyIdentityDetails
    );
    setLogoPreview(profile.logoUrl || "");
    setVerifiedName(
      profile.identityVerification?.status === "verified"
        ? profile.companyName ||
            profile.identityVerification.verifiedName ||
            ""
        : ""
    );
    setVerificationError(null);
    reset({
      companyName: profile.companyName || "",
      logoUrl: profile.logoUrl || "",
      tagline: profile.tagline || "",
      tradeName: profile.tradeName || "",
      gstNumber: profile.gstNumber || "",
      panNumber: profile.panNumber || "",
      address: profile.address || "",
      companyEmail: profile.companyEmail || "",
      companyPhone: profile.companyPhone || "",
      businessType: profile.businessType || "",
      website: profile.website || "",
      billingAddress: profile.billingAddress || "",
      shippingAddress: profile.shippingAddress || "",
      subsidiaryInfo: profile.subsidiaryInfo || [],
      isDefault: (profile.isDefault as "true" | "false") || "false",
    });
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const data = await apiClient.get<{
          ok: boolean;
          companyProfile: CompanyProfileData;
        }>(API.COMPANY_PROFILE, API_ERRORS.COMPANY_PROFILE_LOAD);
        if (mounted) applyProfile(data.companyProfile);
      } catch (e) {
        toast.error(String(e));
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reset]);

  const onSubmit = async (values: CompanyProfileFormValues) => {
    try {
      // companyName / tradeName / address / gstNumber are server-managed once
      // identity is verified.  Strip them from the payload when verified so
      // stale client values can never overwrite the verified copy (the server
      // does the same defensively).
      const payload: CompanyProfileFormValues = isVerified
        ? {
            ...values,
            companyName: undefined,
            tradeName: undefined,
            address: undefined,
            gstNumber: undefined,
          }
        : values;

      const data = await apiClient.patch<{
        ok: boolean;
        companyProfile: CompanyProfileData;
      }>(API.COMPANY_PROFILE, payload, API_ERRORS.COMPANY_PROFILE_UPDATE);
      applyProfile(data.companyProfile);
      toast.success("Company profile updated successfully");
    } catch (e) {
      toast.error(String(e));
    }
  };

  const doReload = async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<{
        ok: boolean;
        companyProfile: CompanyProfileData;
      }>(API.COMPANY_PROFILE, API_ERRORS.COMPANY_PROFILE_LOAD);
      applyProfile(data.companyProfile);
    } catch (e) {
      toast.error(String(e));
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    if (isDirty) {
      setConfirmCancelOpen(true);
      return;
    }
    void doReload();
  };

  const handleStartIdentityVerification = async () => {
    setIsStartingVerification(true);
    setVerificationError(null);
    try {
      const gstinToVerify = (watchedGstin ?? "").trim().toUpperCase();
      const data = await apiClient.post<VerifyGstResponse>(
        API.COMPANY_PROFILE_IDENTITY_VERIFICATION_START,
        { gstin: gstinToVerify },
        API_ERRORS.COMPANY_IDENTITY_VERIFICATION_START
      );

      if (data.identityVerification) {
        setIdentityVerification(data.identityVerification);
      }
      if (data.identityVerificationDetails) {
        setIdentityVerificationDetails(data.identityVerificationDetails);
      }
      if (data.companyName) {
        setVerifiedName(data.companyName);
        setValue("companyName", data.companyName, { shouldValidate: false });
      }
      if (data.tradeName) {
        setValue("tradeName", data.tradeName, { shouldValidate: false });
      }
      if (data.address) {
        setValue("address", data.address, { shouldValidate: false });
      }
      if (data.gstNumber) {
        setValue("gstNumber", data.gstNumber, { shouldValidate: false });
      }
      setIsReVerifying(false);
      toast.success("GSTIN verified successfully.");
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setVerificationError(message);
      toast.error(message);
      try {
        const refreshed = await apiClient.get<{
          ok: boolean;
          companyProfile: CompanyProfileData;
        }>(API.COMPANY_PROFILE, API_ERRORS.COMPANY_PROFILE_LOAD);
        setIdentityVerification(
          refreshed.companyProfile.identityVerification ?? emptyIdentitySummary
        );
        setIdentityVerificationDetails(
          refreshed.companyProfile.identityVerificationDetails ??
            emptyIdentityDetails
        );
      } catch {
        // Ignore secondary refresh errors; primary failure already surfaced.
      }
    } finally {
      setIsStartingVerification(false);
    }
  };

  const verificationDate = formatVerificationDate(
    identityVerification.verifiedAt
  );
  const registrationDate = formatRegistrationDate(
    identityVerificationDetails.registrationDate
  );

  const canVerify =
    gstinIsValid &&
    !isStartingVerification &&
    !isSubmitting &&
    identityVerification.status !== "pending" &&
    showIdentityInput;

  const canSave = isDirty && !isSubmitting;

  // Office management handlers
  const handleAddOffice = () => {
    setEditingOffice(null);
    setIsAddingOffice(true);
    setOfficeFormData({ name: "", address: "", phone: "", email: "" });
  };

  const handleEditOffice = (office: Office) => {
    setEditingOffice(office);
    setIsAddingOffice(false);
    setOfficeFormData({
      name: office.name,
      address: office.contact?.address || "",
      phone: office.contact?.phone || "",
      email: office.contact?.email || "",
    });
  };

  const handleSaveOffice = async () => {
    if (!officeFormData.name.trim()) {
      toast.error("Office name is required");
      return;
    }

    const contact: OfficeContact = {
      address: officeFormData.address || undefined,
      phone: officeFormData.phone || undefined,
      email: officeFormData.email || undefined,
    };

    try {
      if (editingOffice) {
        await updateOffice.mutateAsync({ name: officeFormData.name, contact });
        setEditingOffice(null);
      } else {
        await createOffice.mutateAsync({ name: officeFormData.name, contact });
        setIsAddingOffice(false);
      }
      setOfficeFormData({ name: "", address: "", phone: "", email: "" });
    } catch {
      // Error handling is done in the mutation hooks
    }
  };

  const handleCancelOfficeEdit = () => {
    setEditingOffice(null);
    setIsAddingOffice(false);
    setOfficeFormData({ name: "", address: "", phone: "", email: "" });
  };

  const handleRequestDeleteOffice = (office: Office) => {
    setOfficePendingDelete(office);
  };

  const handleConfirmDeleteOffice = async () => {
    if (!officePendingDelete) return;
    try {
      await deleteOffice.mutateAsync(officePendingDelete.id);
      setOfficePendingDelete(null);
    } catch {
      // Error handling is done in the mutation hook
    }
  };

  if (loading) {
    return <LoadingOverlay message="Loading company profile..." size="md" />;
  }

  return (
    <div>
      {showWizardBanner && orgId && (
        <WizardReturnBanner
          orgId={orgId}
          onDismiss={() => setShowWizardBanner(false)}
        />
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="h-full">
        <StickyFormLayout
          maxHeight="calc(100vh - 280px)"
          actions={
            <FormActions
              secondaryAction={
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCancel}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
              }
              primaryAction={
                <Button
                  type="submit"
                  loading={isSubmitting}
                  loadingText="Saving changes..."
                  disabled={!canSave}
                >
                  Save Changes
                </Button>
              }
            />
          }
        >
          <div className="space-y-6">
            {/* Company header */}
            <div className="flex items-start gap-4 pb-4 border-b">
              <Avatar className="h-16 w-16 shrink-0 border">
                {logoPreview ? (
                  <AvatarImage src={logoPreview} alt="Company logo" />
                ) : null}
                <AvatarFallback className="text-lg">
                  {verifiedName || watchedCompanyName ? (
                    getInitials(verifiedName || watchedCompanyName || "")
                  ) : (
                    <Building2 className="h-6 w-6" aria-hidden="true" />
                  )}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3
                    className={`font-semibold text-lg truncate ${
                      verifiedName ? "" : "text-muted-foreground font-normal"
                    }`}
                  >
                    {headerName}
                  </h3>
                  <Badge
                    variant={getVerificationBadgeVariant(
                      identityVerification.status
                    )}
                    className="gap-1"
                  >
                    {identityVerification.status === "verified" ? (
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    ) : identityVerification.status === "pending" ? (
                      <Clock3 className="h-3 w-3" aria-hidden="true" />
                    ) : identityVerification.status === "failed" ? (
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Lock className="h-3 w-3" aria-hidden="true" />
                    )}
                    {getVerificationLabel(identityVerification.status)}
                  </Badge>
                </div>
                {identityVerification.verifiedTradeName && (
                  <p className="text-sm text-muted-foreground truncate">
                    {identityVerification.verifiedTradeName}
                    {verificationDate && isVerified ? (
                      <span className="ml-2 text-xs">
                        · Verified on {verificationDate}
                      </span>
                    ) : null}
                  </p>
                )}
                <div className="flex items-center gap-3 pt-1">
                  <Progress
                    value={completeness}
                    className="h-1.5 flex-1 max-w-[260px]"
                    aria-label="Company profile completeness"
                  />
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {completeness}% complete
                  </span>
                </div>
              </div>
            </div>

            {/* Tabs */}
            <Tabs
              value={activeTab}
              onValueChange={handleTabChange}
              className="w-full"
            >
              <div className="border-b overflow-x-auto">
                <TabsList className="w-max justify-start rounded-none h-auto p-0 bg-transparent">
                  {COMPANY_TABS.map(({ value, label, icon: Icon }) => (
                    <TabsTrigger
                      key={value}
                      value={value}
                      className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary data-[state=active]:font-semibold gap-2 px-4 pb-2 whitespace-nowrap"
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>

              {/* About Tab: GST-first */}
              <TabsContent value="about" className="pt-6 space-y-6">
                {/* Verified identity (only when verified and not re-verifying) */}
                {isVerified && !isReVerifying && (
                  <Card className="p-5 space-y-5">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex items-start gap-2 min-w-0">
                        <ShieldCheck
                          className="h-5 w-5 text-primary shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <h4 className="font-semibold text-base leading-tight">
                            Verified identity
                          </h4>
                          <p className="text-xs text-muted-foreground mt-1">
                            Auto-filled from your GSTIN via Setu.
                            {verificationDate
                              ? ` Verified on ${verificationDate}.`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setIsReVerifying(true);
                          setVerificationError(null);
                        }}
                        disabled={isSubmitting || isStartingVerification}
                        className="shrink-0"
                      >
                        Re-verify
                      </Button>
                    </div>

                    <DetailGroup title="Identity">
                      <DetailRow
                        label="Company name"
                        value={identityVerification.verifiedName}
                      />
                      <DetailRow
                        label="Trade name"
                        value={
                          identityVerification.verifiedTradeName ??
                          identityVerificationDetails.tradeName
                        }
                      />
                      <DetailRow
                        label="GSTIN"
                        value={watchedGstin || null}
                      />
                      <DetailRow
                        label="Document type"
                        value={
                          identityVerification.verifiedDocumentType || "GSTIN"
                        }
                      />
                    </DetailGroup>

                    <DetailGroup title="Tax classification">
                      <DetailRow
                        label="Constitution"
                        value={
                          identityVerificationDetails.constitutionOfBusiness
                        }
                      />
                      <DetailRow
                        label="Tax payer type"
                        value={identityVerificationDetails.taxPayerType}
                      />
                      <DetailRow
                        label="Status"
                        value={identityVerificationDetails.companyStatus}
                      />
                      <DetailRow
                        label="Registration date"
                        value={registrationDate}
                      />
                    </DetailGroup>

                    <DetailGroup title="Location & audit">
                      <div className="md:col-span-2">
                        <DetailRow
                          label="Principal address"
                          value={
                            identityVerification.verifiedAddress ??
                            identityVerificationDetails.principalAddress
                          }
                        />
                      </div>
                      <div className="md:col-span-2">
                        <DetailRow
                          label="Jurisdiction"
                          value={identityVerificationDetails.jurisdiction}
                        />
                      </div>
                      <div className="md:col-span-2">
                        <DetailRow
                          label="Verification reference"
                          value={identityVerification.reference}
                          breakAll
                        />
                      </div>
                    </DetailGroup>
                  </Card>
                )}

                {/* Identity input (shown when not verified, or when re-verifying) */}
                {showIdentityInput && (
                  <Card className="p-5 space-y-5">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <h4 className="font-semibold text-base leading-tight">
                          {isReVerifying
                            ? "Re-verify your GSTIN"
                            : "Verify your company"}
                        </h4>
                        <p className="text-sm text-muted-foreground mt-1">
                          Enter your GSTIN. We will verify it with the GST
                          department via Setu and auto-fill your company name,
                          trade name, and principal address.
                        </p>
                      </div>
                      {isReVerifying && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setIsReVerifying(false);
                            setVerificationError(null);
                          }}
                          disabled={isStartingVerification}
                          className="shrink-0"
                        >
                          Cancel
                        </Button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="gstNumber">
                        GSTIN <span className="text-destructive">*</span>
                      </Label>
                      <div className="flex flex-col sm:flex-row sm:items-stretch gap-3">
                        <Input
                          id="gstNumber"
                          placeholder="27AAICB3918J1CT"
                          {...register("gstNumber", {
                            onChange: (e) => {
                              const next = e.target.value.toUpperCase();
                              if (next !== e.target.value) {
                                setValue("gstNumber", next, {
                                  shouldValidate: true,
                                });
                              }
                            },
                          })}
                          disabled={isSubmitting}
                          className="uppercase tracking-wider sm:flex-1"
                          maxLength={15}
                          aria-invalid={Boolean(errors.gstNumber)}
                        />
                        <Button
                          type="button"
                          onClick={handleStartIdentityVerification}
                          disabled={!canVerify}
                          loading={isStartingVerification}
                          loadingText="Verifying..."
                          className="sm:shrink-0"
                        >
                          {isReVerifying ? "Re-verify GSTIN" : "Verify GSTIN"}
                        </Button>
                      </div>
                      {errors.gstNumber ? (
                        <p className="text-xs text-destructive">
                          {errors.gstNumber.message}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          15 characters, e.g. 27AAICB3918J1CT.
                        </p>
                      )}
                    </div>

                    {identityVerification.status === "failed" && !isStartingVerification && (
                      <div className="flex items-center gap-2 text-sm">
                        <ShieldAlert
                          className="h-4 w-4 text-destructive"
                          aria-hidden="true"
                        />
                        <span className="text-destructive">
                          {verificationError ||
                            "Verification failed. Please try again."}
                        </span>
                      </div>
                    )}
                    {(isStartingVerification ||
                      identityVerification.status === "pending") && (
                      <div className="flex items-center gap-2 text-sm">
                        <LoadingSpinner size="sm" className="h-4 w-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="text-muted-foreground">
                          Verifying with Setu...
                        </span>
                      </div>
                    )}
                  </Card>
                )}

                {/* Additional details */}
                <Card className="p-5 space-y-5">
                  <div>
                    <h4 className="font-semibold text-base">
                      Additional details
                    </h4>
                    <p className="text-sm text-muted-foreground mt-1">
                      Public-facing branding and optional secondary identifiers.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="logoUrl">Company logo URL</Label>
                    <Input
                      id="logoUrl"
                      placeholder="https://..."
                      {...register("logoUrl")}
                      disabled={isSubmitting}
                    />
                    {errors.logoUrl && (
                      <p className="text-xs text-destructive">
                        {errors.logoUrl.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="tagline">Tagline / slogan</Label>
                    <Input
                      id="tagline"
                      placeholder="Building the future together"
                      {...register("tagline")}
                      disabled={isSubmitting}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="panNumber">PAN number</Label>
                      <Input
                        id="panNumber"
                        placeholder="AAAAA0000A"
                        {...register("panNumber")}
                        disabled={isSubmitting}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="businessType">Business type</Label>
                      <Input
                        id="businessType"
                        placeholder="Software Development"
                        {...register("businessType")}
                        disabled={isSubmitting}
                      />
                    </div>
                  </div>
                </Card>
              </TabsContent>

              {/* Contact & Address tab */}
              <TabsContent value="contact" className="pt-6 space-y-6">
                <Card className="p-5 space-y-5">
                  <div>
                    <h4 className="font-semibold text-base">Contact</h4>
                    <p className="text-sm text-muted-foreground mt-1">
                      How customers and partners reach you.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="companyEmail">Company email</Label>
                      <Input
                        id="companyEmail"
                        type="email"
                        placeholder="info@company.com"
                        {...register("companyEmail")}
                        disabled={isSubmitting}
                      />
                      {errors.companyEmail && (
                        <p className="text-xs text-destructive">
                          {errors.companyEmail.message}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="companyPhone">Company phone</Label>
                      <Input
                        id="companyPhone"
                        placeholder="+91 98765 43210"
                        {...register("companyPhone")}
                        disabled={isSubmitting}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="website">Website</Label>
                    <Input
                      id="website"
                      placeholder="https://company.com"
                      {...register("website")}
                      disabled={isSubmitting}
                    />
                    {errors.website && (
                      <p className="text-xs text-destructive">
                        {errors.website.message}
                      </p>
                    )}
                  </div>
                </Card>

                <Card className="p-5 space-y-5">
                  <div>
                    <h4 className="font-semibold text-base">Addresses</h4>
                    <p className="text-sm text-muted-foreground mt-1">
                      {isVerified
                        ? "Principal address is locked from GST verification. Billing and shipping addresses are editable below."
                        : "Company address will be set from GST verification. Set billing and shipping addresses manually if they differ."}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="address" className="flex items-center gap-2">
                      Company address
                      {isVerified && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-normal text-muted-foreground">
                          <Lock className="h-3 w-3" aria-hidden="true" /> Locked
                          by verification
                        </span>
                      )}
                    </Label>
                    <Textarea
                      id="address"
                      placeholder="Principal place of business"
                      rows={2}
                      {...register("address")}
                      disabled={isSubmitting || isVerified}
                      className={isVerified ? "bg-muted/50" : undefined}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="billingAddress">Billing address</Label>
                      <Textarea
                        id="billingAddress"
                        placeholder="Billing address..."
                        rows={2}
                        {...register("billingAddress")}
                        disabled={isSubmitting}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="shippingAddress">Shipping address</Label>
                      <Textarea
                        id="shippingAddress"
                        placeholder="Shipping address..."
                        rows={2}
                        {...register("shippingAddress")}
                        disabled={isSubmitting}
                      />
                    </div>
                  </div>
                </Card>
              </TabsContent>

              {/* Subsidiaries tab */}
              <TabsContent value="subsidiaries" className="pt-6">
                <Card className="p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <h4 className="font-semibold text-base">
                        Subsidiary companies
                      </h4>
                      <p className="text-sm text-muted-foreground mt-1">
                        Child entities that roll up to this company.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        appendSubsidiary({
                          name: "",
                          businessType: "",
                          website: "",
                          isDefault: false,
                        })
                      }
                    >
                      <Plus className="h-4 w-4 mr-1" aria-hidden="true" /> Add
                      subsidiary
                    </Button>
                  </div>

                  {subsidiaryFields.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No subsidiary companies added.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {subsidiaryFields.map((field, index) => {
                        const nameId = `subsidiary-${index}-name`;
                        const typeId = `subsidiary-${index}-type`;
                        const siteId = `subsidiary-${index}-website`;
                        return (
                          <Card key={field.id}>
                            <CardContent className="pt-4">
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                <div>
                                  <Label htmlFor={nameId} className="sr-only">
                                    Subsidiary name
                                  </Label>
                                  <Input
                                    id={nameId}
                                    placeholder="Subsidiary name"
                                    {...register(
                                      `subsidiaryInfo.${index}.name`
                                    )}
                                  />
                                </div>
                                <div>
                                  <Label htmlFor={typeId} className="sr-only">
                                    Business type
                                  </Label>
                                  <Input
                                    id={typeId}
                                    placeholder="Business type"
                                    {...register(
                                      `subsidiaryInfo.${index}.businessType`
                                    )}
                                  />
                                </div>
                                <div className="flex gap-2">
                                  <div className="flex-1">
                                    <Label
                                      htmlFor={siteId}
                                      className="sr-only"
                                    >
                                      Website
                                    </Label>
                                    <Input
                                      id={siteId}
                                      placeholder="Website"
                                      {...register(
                                        `subsidiaryInfo.${index}.website`
                                      )}
                                    />
                                  </div>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => removeSubsidiary(index)}
                                    aria-label="Remove subsidiary"
                                  >
                                    <Trash2
                                      className="h-4 w-4"
                                      aria-hidden="true"
                                    />
                                  </Button>
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </Card>
              </TabsContent>

              {/* Branches tab */}
              <TabsContent value="branches" className="pt-6">
                <Card className="p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <h4 className="font-semibold text-base">
                        Branch offices
                      </h4>
                      <p className="text-sm text-muted-foreground mt-1">
                        Physical office locations. Synced with Organization
                        Structure.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAddOffice}
                      disabled={isAddingOffice || Boolean(editingOffice)}
                    >
                      <Plus className="h-4 w-4 mr-1" aria-hidden="true" /> Add
                      office
                    </Button>
                  </div>

                  {officesLoading ? (
                    <LoadingOverlay
                      message="Loading offices..."
                      size="md"
                      className="py-4"
                    />
                  ) : offices.length === 0 && !isAddingOffice ? (
                    <p className="text-sm text-muted-foreground py-2">
                      No branch offices added yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {offices.map((office) => (
                        <Card key={office.id}>
                          <CardContent className="pt-4">
                            {editingOffice?.id === office.id ? (
                              <OfficeEditForm
                                data={officeFormData}
                                onChange={setOfficeFormData}
                                onCancel={handleCancelOfficeEdit}
                                onSave={handleSaveOffice}
                                isPending={updateOffice.isPending}
                                saveLabel="Save changes"
                                savingLabel="Saving..."
                              />
                            ) : (
                              <div className="flex items-start justify-between">
                                <div className="flex-1 space-y-1">
                                  <div className="flex items-center gap-2">
                                    <MapPin
                                      className="h-4 w-4 text-muted-foreground"
                                      aria-hidden="true"
                                    />
                                    <h4 className="font-medium">
                                      {office.name}
                                    </h4>
                                    {office.memberCount > 0 && (
                                      <Badge
                                        variant="secondary"
                                        className="text-[11px]"
                                      >
                                        {office.memberCount}{" "}
                                        {office.memberCount === 1
                                          ? "member"
                                          : "members"}
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="text-sm text-muted-foreground space-y-0.5 ml-6">
                                    {office.contact?.address && (
                                      <p>{office.contact.address}</p>
                                    )}
                                    {office.contact?.phone && (
                                      <p>Phone: {office.contact.phone}</p>
                                    )}
                                    {office.contact?.email && (
                                      <p>Email: {office.contact.email}</p>
                                    )}
                                  </div>
                                </div>
                                <div className="flex gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleEditOffice(office)}
                                    aria-label={`Edit ${office.name}`}
                                  >
                                    <Edit
                                      className="h-4 w-4"
                                      aria-hidden="true"
                                    />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={() =>
                                      handleRequestDeleteOffice(office)
                                    }
                                    disabled={deleteOffice.isPending}
                                    aria-label={`Delete ${office.name}`}
                                  >
                                    <Trash2
                                      className="h-4 w-4"
                                      aria-hidden="true"
                                    />
                                  </Button>
                                </div>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      ))}

                      {isAddingOffice && (
                        <Card className="border-primary">
                          <CardContent className="pt-4">
                            <OfficeEditForm
                              data={officeFormData}
                              onChange={setOfficeFormData}
                              onCancel={handleCancelOfficeEdit}
                              onSave={handleSaveOffice}
                              isPending={createOffice.isPending}
                              saveLabel="Add office"
                              savingLabel="Adding..."
                            />
                          </CardContent>
                        </Card>
                      )}
                    </div>
                  )}
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </StickyFormLayout>
      </form>

      {/* Unsaved changes confirmation */}
      <Dialog
        open={confirmCancelOpen}
        onOpenChange={(open) => {
          if (!isSubmitting) setConfirmCancelOpen(open);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle
                className="h-5 w-5 text-amber-600"
                aria-hidden="true"
              />
              Discard unsaved changes?
            </DialogTitle>
            <DialogDescription>
              You have unsaved edits to this company profile. Cancelling will
              revert them to the last saved values.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmCancelOpen(false)}
              disabled={isSubmitting}
            >
              Keep editing
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                setConfirmCancelOpen(false);
                await doReload();
              }}
              disabled={isSubmitting}
            >
              Discard changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete branch office confirmation */}
      <Dialog
        open={Boolean(officePendingDelete)}
        onOpenChange={(open) => {
          if (!open && !deleteOffice.isPending) setOfficePendingDelete(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle
                className="h-5 w-5 text-destructive"
                aria-hidden="true"
              />
              Delete branch office
            </DialogTitle>
            <DialogDescription asChild>
              <div>
                Are you sure you want to delete{" "}
                <strong>{officePendingDelete?.name}</strong>? This action
                cannot be undone.
                {officePendingDelete && officePendingDelete.memberCount > 0 && (
                  <span className="block mt-2 text-amber-600 dark:text-amber-400">
                    This office has {officePendingDelete.memberCount}{" "}
                    {officePendingDelete.memberCount === 1
                      ? "member"
                      : "members"}{" "}
                    who will be unassigned.
                  </span>
                )}
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOfficePendingDelete(null)}
              disabled={deleteOffice.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDeleteOffice}
              loading={deleteOffice.isPending}
              loadingText="Deleting..."
              disabled={deleteOffice.isPending}
            >
              Delete office
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ============================================================================
// Inline office edit form (used for both add and update flows)
// ============================================================================

function OfficeEditForm({
  data,
  onChange,
  onCancel,
  onSave,
  isPending,
  saveLabel,
  savingLabel,
}: {
  data: OfficeFormData;
  onChange: (next: OfficeFormData) => void;
  onCancel: () => void;
  onSave: () => void;
  isPending: boolean;
  saveLabel: string;
  savingLabel: string;
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="office-name">
            Office name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="office-name"
            placeholder="e.g. Mumbai HQ"
            value={data.name}
            onChange={(e) => onChange({ ...data, name: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="office-phone">Phone</Label>
          <Input
            id="office-phone"
            placeholder="+91 98765 43210"
            value={data.phone}
            onChange={(e) => onChange({ ...data, phone: e.target.value })}
          />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="office-email">Email</Label>
          <Input
            id="office-email"
            type="email"
            placeholder="office@company.com"
            value={data.email}
            onChange={(e) => onChange({ ...data, email: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="office-address">Address</Label>
          <Input
            id="office-address"
            placeholder="Street, city"
            value={data.address}
            onChange={(e) => onChange({ ...data, address: e.target.value })}
          />
        </div>
      </div>
      <div className="flex gap-2 justify-end">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCancel}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={onSave}
          loading={isPending}
          loadingText={savingLabel}
          disabled={isPending}
        >
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}

function DetailGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
        {title}
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{children}</div>
    </div>
  );
}

function DetailRow({
  label,
  value,
  breakAll,
}: {
  label: string;
  value: string | null | undefined;
  breakAll?: boolean;
}) {
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className={`text-sm mt-1 ${breakAll ? "break-all" : ""}`}>
        {value && value.trim().length > 0 ? value : "—"}
      </p>
    </div>
  );
}
