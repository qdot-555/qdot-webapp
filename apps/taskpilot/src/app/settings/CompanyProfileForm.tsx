"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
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
  ChevronDown,
  Shield,
  Settings2,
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
  CompanyPanVerificationDetails,
  CompanyPanVerificationSummary,
} from "@/lib/identity/types";
import { extractPanFromGstin, gstinMatchesPan } from "@/lib/identity/tax-ids";
import { normalizePan } from "@/lib/identity/setu-pan";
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
import { CompanyStatutoryPanel } from "./company/CompanyStatutoryPanel";
import { CompanyFeaturesPanel } from "./company/CompanyFeaturesPanel";
import { gstinChecksumOk } from "@/lib/gstin";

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

const emptyPanSummary: CompanyPanVerificationSummary = {
  status: "unverified",
  provider: null,
  reference: null,
  verifiedAt: null,
  verifiedName: null,
};

const emptyPanDetails: CompanyPanVerificationDetails = {
  firstName: null,
  middleName: null,
  lastName: null,
  category: null,
  aadhaarSeedingStatus: null,
};

const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][A-Z][0-9A-Z]$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

const COMPANY_TABS = [
  { value: "about", label: "About", icon: Building2 },
  { value: "contact", label: "Contact & Address", icon: Contact },
  { value: "statutory", label: "Statutory", icon: Shield },
  { value: "features", label: "Features", icon: Settings2 },
  { value: "branches", label: "Branch Offices", icon: MapPin },
  { value: "subsidiaries", label: "Subsidiaries", icon: Network },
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

type VerifyPanResponse = {
  ok: boolean;
  error?: string;
  panVerification: CompanyPanVerificationSummary | null;
  panVerificationDetails: CompanyPanVerificationDetails | null;
  panNumber: string | null;
  companyName: string | null;
  panConsentGiven: string | null;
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
 * GST / PAN verification + at least one branch office configured.
 */
function computeCompleteness(
  values: CompanyProfileFormValues,
  isGstVerified: boolean,
  isPanVerified: boolean,
  officeCount: number
): number {
  const panFilled =
    typeof values.panNumber === "string" &&
    PAN_REGEX.test(values.panNumber.trim().toUpperCase());
  const fields: Array<string | null | undefined | boolean> = [
    values.logoUrl,
    values.tagline,
    panFilled ? "pan" : "",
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
  const gstWeight = isGstVerified ? 2 : 0;
  const panVerifyWeight = isPanVerified ? 2 : 0;
  const branchWeight = officeCount > 0 ? 2 : 0;
  const total = fields.length + 2 + 2 + 2;
  return Math.round(
    ((filled + gstWeight + panVerifyWeight + branchWeight) / total) * 100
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
  const [isStartingPanVerification, setIsStartingPanVerification] =
    useState<boolean>(false);
  const [isReVerifyingPan, setIsReVerifyingPan] = useState<boolean>(false);
  const [panVerification, setPanVerification] =
    useState<CompanyPanVerificationSummary>(emptyPanSummary);
  const [panVerificationDetails, setPanVerificationDetails] =
    useState<CompanyPanVerificationDetails>(emptyPanDetails);
  const [panVerificationError, setPanVerificationError] = useState<string | null>(
    null
  );
  const [showMissingPanAlert, setShowMissingPanAlert] = useState(false);
  const [panPrefillHint, setPanPrefillHint] = useState(false);
  const panInputRef = useRef<HTMLInputElement | null>(null);
  const didFocusMissingPan = useRef(false);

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
  const [companyProfileId, setCompanyProfileId] = useState<string>("");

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
    setError,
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
  const watchedPan = watch("panNumber");
  const panConsentGiven = watch("panConsentGiven");
  const watchedValues = watch();

  const gstinIsValid =
    GSTIN_REGEX.test((watchedGstin ?? "").trim().toUpperCase()) && gstinChecksumOk(watchedGstin ?? "");
  const panIsValid = PAN_REGEX.test((watchedPan ?? "").trim().toUpperCase());
  const isVerified = identityVerification.status === "verified";
  const isPanVerified = panVerification.status === "verified";
  const showIdentityInput = !isVerified || isReVerifying;
  const showPanInput = !isPanVerified || isReVerifyingPan;
  const panGstMismatch =
    Boolean(watchedGstin?.trim()) &&
    Boolean(watchedPan?.trim()) &&
    !gstinMatchesPan(watchedGstin, watchedPan);
  const headerName =
    verifiedName ||
    panVerification.verifiedName ||
    (watchedCompanyName && watchedCompanyName.trim().length > 0
      ? watchedCompanyName
      : "Unverified company");
  const completeness = useMemo(
    () =>
      computeCompleteness(
        watchedValues,
        isVerified,
        isPanVerified,
        offices.length
      ),
    [watchedValues, isVerified, isPanVerified, offices.length]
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
    setCompanyProfileId(profile.id || "");
    setIdentityVerification(
      profile.identityVerification ?? emptyIdentitySummary
    );
    setIdentityVerificationDetails(
      profile.identityVerificationDetails ?? emptyIdentityDetails
    );
    setPanVerification(profile.panVerification ?? emptyPanSummary);
    setPanVerificationDetails(
      profile.panVerificationDetails ?? emptyPanDetails
    );
    setLogoPreview(profile.logoUrl || "");
    setVerifiedName(
      profile.identityVerification?.status === "verified"
        ? profile.companyName ||
            profile.identityVerification.verifiedName ||
            ""
        : profile.panVerification?.status === "verified"
          ? profile.companyName || profile.panVerification.verifiedName || ""
          : ""
    );
    setVerificationError(null);
    setPanVerificationError(null);
    const hasPan =
      typeof profile.panNumber === "string" &&
      profile.panNumber.trim().length > 0;
    setShowMissingPanAlert(!hasPan);
    setPanPrefillHint(false);
    reset({
      companyName: profile.companyName || "",
      logoUrl: profile.logoUrl || "",
      tagline: profile.tagline || "",
      tradeName: profile.tradeName || "",
      gstNumber: profile.gstNumber || "",
      panNumber: profile.panNumber || "",
      panConsentGiven:
        (profile.panConsentGiven as "true" | "false") || "false",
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
    if (!isVerified && (!values.companyName || values.companyName.trim().length === 0)) {
      setError("companyName", {
        type: "manual",
        message: "Company name is required",
      });
      toast.error("Company name is required");
      return;
    }

    try {
      // companyName / tradeName / address / gstNumber are server-managed once
      // GST identity is verified. panNumber is locked once PAN is verified.
      const payload: CompanyProfileFormValues = {
        ...values,
        panNumber: normalizePan(values.panNumber),
        ...(isVerified
          ? {
              companyName: undefined,
              tradeName: undefined,
              address: undefined,
              gstNumber: undefined,
            }
          : {}),
        ...(isPanVerified ? { panNumber: normalizePan(values.panNumber) } : {}),
      };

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
        const extracted = extractPanFromGstin(data.gstNumber);
        const currentPan = (watchedPan ?? "").trim();
        if (extracted && !currentPan && !isPanVerified) {
          setValue("panNumber", extracted, {
            shouldValidate: true,
            shouldDirty: true,
          });
          setPanPrefillHint(true);
          setShowMissingPanAlert(false);
        }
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

  const handleStartPanVerification = async () => {
    setIsStartingPanVerification(true);
    setPanVerificationError(null);
    try {
      const panToVerify = normalizePan(watchedPan ?? "");
      const data = await apiClient.post<VerifyPanResponse>(
        API.COMPANY_PROFILE_PAN_VERIFICATION_START,
        { pan: panToVerify, consent: panConsentGiven === "true" },
        API_ERRORS.COMPANY_PAN_VERIFICATION_START
      );

      if (data.panVerification) {
        setPanVerification(data.panVerification);
      }
      if (data.panVerificationDetails) {
        setPanVerificationDetails(data.panVerificationDetails);
      }
      if (data.panNumber) {
        setValue("panNumber", data.panNumber, { shouldValidate: true });
      }
      if (data.panConsentGiven) {
        setValue(
          "panConsentGiven",
          data.panConsentGiven === "true" ? "true" : "false",
          { shouldValidate: false }
        );
      }
      if (data.companyName && !isVerified) {
        setVerifiedName(data.companyName);
        setValue("companyName", data.companyName, { shouldValidate: false });
      }
      setIsReVerifyingPan(false);
      setShowMissingPanAlert(false);
      setPanPrefillHint(false);
      toast.success("Company PAN verified successfully.");
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setPanVerificationError(message);
      toast.error(message);
      try {
        const refreshed = await apiClient.get<{
          ok: boolean;
          companyProfile: CompanyProfileData;
        }>(API.COMPANY_PROFILE, API_ERRORS.COMPANY_PROFILE_LOAD);
        setPanVerification(
          refreshed.companyProfile.panVerification ?? emptyPanSummary
        );
        setPanVerificationDetails(
          refreshed.companyProfile.panVerificationDetails ?? emptyPanDetails
        );
      } catch {
        // Ignore secondary refresh errors.
      }
    } finally {
      setIsStartingPanVerification(false);
    }
  };

  const verificationDate = formatVerificationDate(
    identityVerification.verifiedAt
  );
  const panVerificationDate = formatVerificationDate(panVerification.verifiedAt);
  const registrationDate = formatRegistrationDate(
    identityVerificationDetails.registrationDate
  );

  const canVerify =
    gstinIsValid &&
    !isStartingVerification &&
    !isSubmitting &&
    identityVerification.status !== "pending" &&
    showIdentityInput;

  const canVerifyPan =
    panIsValid &&
    panConsentGiven === "true" &&
    !isStartingPanVerification &&
    !isSubmitting &&
    panVerification.status !== "pending" &&
    showPanInput &&
    !panGstMismatch;

  const canSave = isDirty && !isSubmitting;
  const showProfileFormActions =
    activeTab === "about" ||
    activeTab === "contact" ||
    activeTab === "subsidiaries";

  // Prefill PAN from GSTIN when PAN is empty and not verified.
  useEffect(() => {
    if (isPanVerified || !showPanInput) return;
    const currentPan = (watchedPan ?? "").trim();
    if (currentPan.length > 0) return;
    if (!gstinIsValid || !watchedGstin) return;
    const extracted = extractPanFromGstin(watchedGstin);
    if (!extracted) return;
    setValue("panNumber", extracted, { shouldValidate: true, shouldDirty: true });
    setPanPrefillHint(true);
    setShowMissingPanAlert(false);
  }, [
    watchedGstin,
    gstinIsValid,
    watchedPan,
    isPanVerified,
    showPanInput,
    setValue,
  ]);

  // Prompt + focus for existing profiles missing PAN.
  useEffect(() => {
    if (loading || !showMissingPanAlert || didFocusMissingPan.current) return;
    didFocusMissingPan.current = true;
    if (activeTab !== "about") {
      handleTabChange("about");
    }
    const timer = window.setTimeout(() => {
      panInputRef.current?.focus();
      panInputRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loading, showMissingPanAlert, activeTab, handleTabChange]);

  useEffect(() => {
    if (panIsValid) setShowMissingPanAlert(false);
  }, [panIsValid]);

  const { ref: panRegisterRef, ...panRegisterRest } = register("panNumber", {
    onChange: (e) => {
      const next = e.target.value.toUpperCase();
      if (next !== e.target.value) {
        setValue("panNumber", next, {
          shouldValidate: true,
        });
      }
      setPanPrefillHint(false);
    },
  });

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

      <form
        onSubmit={(e) => {
          if (!showProfileFormActions) {
            e.preventDefault();
            return;
          }
          void handleSubmit(onSubmit)(e);
        }}
      >
        <StickyFormLayout
          showActionsBorder={showProfileFormActions}
          actionsClassName={
            showProfileFormActions ? undefined : "hidden border-0 p-0 m-0 h-0 overflow-hidden"
          }
          actions={
            showProfileFormActions ? (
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
            ) : null
          }
        >
          <div className="space-y-3">
            {/* Company header — compact so tabs/forms stay above the fold */}
            <div className="flex items-center gap-3 pb-2.5 border-b">
              <Avatar className="h-10 w-10 shrink-0 border">
                {logoPreview ? (
                  <AvatarImage src={logoPreview} alt="Company logo" />
                ) : null}
                <AvatarFallback className="text-sm">
                  {verifiedName || watchedCompanyName ? (
                    getInitials(verifiedName || watchedCompanyName || "")
                  ) : (
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3
                    className={`font-semibold text-base truncate ${
                      verifiedName || panVerification.verifiedName
                        ? ""
                        : "text-muted-foreground font-normal"
                    }`}
                  >
                    {headerName}
                  </h3>
                  <Badge
                    variant={getVerificationBadgeVariant(panVerification.status)}
                    className="gap-1 h-5 px-1.5 text-[10px]"
                  >
                    {panVerification.status === "verified" ? (
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    ) : panVerification.status === "pending" ? (
                      <Clock3 className="h-3 w-3" aria-hidden="true" />
                    ) : panVerification.status === "failed" ? (
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Lock className="h-3 w-3" aria-hidden="true" />
                    )}
                    PAN {getVerificationLabel(panVerification.status)}
                  </Badge>
                  <Badge
                    variant={getVerificationBadgeVariant(
                      identityVerification.status
                    )}
                    className="gap-1 h-5 px-1.5 text-[10px]"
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
                    GSTIN {getVerificationLabel(identityVerification.status)}
                  </Badge>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  {identityVerification.verifiedTradeName ? (
                    <p className="text-xs text-muted-foreground truncate max-w-md">
                      {identityVerification.verifiedTradeName}
                      {verificationDate && isVerified ? (
                        <span className="ml-1.5">
                          · Verified on {verificationDate}
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                  <div className="flex items-center gap-2 min-w-[140px] max-w-[200px] flex-1">
                    <Progress
                      value={completeness}
                      className="h-1 flex-1"
                      aria-label="Company profile completeness"
                    />
                    <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                      {completeness}%
                    </span>
                  </div>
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
                      className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary data-[state=active]:font-semibold gap-1.5 px-3 py-1.5 whitespace-nowrap text-sm"
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>

              {/* About Tab: PAN required, GST optional */}
              <TabsContent value="about" className="pt-3 space-y-4">
                {showMissingPanAlert && (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Company PAN is required</AlertTitle>
                    <AlertDescription>
                      Add your company PAN to save profile changes. You can
                      optionally verify it with the Income Tax department via
                      Setu.
                    </AlertDescription>
                  </Alert>
                )}

                {/* Company Name & Legal Identity */}
                <Card className="p-5 space-y-5">
                  <div>
                    <h4 className="font-semibold text-base">
                      Company Name &amp; Identity
                    </h4>
                    <p className="text-sm text-muted-foreground mt-1">
                      Legal registered name and trade name of your business.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="companyName">
                      Company name <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="companyName"
                      placeholder="e.g. Acme Technologies Pvt Ltd"
                      {...register("companyName")}
                      disabled={isSubmitting || (isVerified && !isReVerifying)}
                      aria-invalid={Boolean(errors.companyName)}
                    />
                    {errors.companyName ? (
                      <p className="text-xs text-destructive">
                        {errors.companyName.message}
                      </p>
                    ) : isVerified && !isReVerifying ? (
                      <p className="text-xs text-muted-foreground">
                        Auto-filled from your verified GSTIN identity. Click Re-verify under Verified GSTIN to update.
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        The legal registered name of your organization.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="tradeName">Trade name</Label>
                    <Input
                      id="tradeName"
                      placeholder="e.g. Acme Tech (optional)"
                      {...register("tradeName")}
                      disabled={isSubmitting || (isVerified && !isReVerifying)}
                    />
                    {errors.tradeName ? (
                      <p className="text-xs text-destructive">
                        {errors.tradeName.message}
                      </p>
                    ) : isVerified && !isReVerifying ? (
                      <p className="text-xs text-muted-foreground">
                        Auto-filled from your verified GSTIN identity.
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        The trade or brand name if different from legal company name.
                      </p>
                    )}
                  </div>
                </Card>

                {/* Company PAN — verified state */}
                {isPanVerified && !isReVerifyingPan && (
                  <Card className="p-5 space-y-5">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex items-start gap-2 min-w-0">
                        <ShieldCheck
                          className="h-5 w-5 text-primary shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <h4 className="font-semibold text-base leading-tight">
                            Verified company PAN
                          </h4>
                          <p className="text-xs text-muted-foreground mt-1">
                            Verified with the Income Tax department via Setu.
                            {panVerificationDate
                              ? ` Verified on ${panVerificationDate}.`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setIsReVerifyingPan(true);
                          setPanVerificationError(null);
                        }}
                        disabled={isSubmitting || isStartingPanVerification}
                        className="shrink-0"
                      >
                        Re-verify
                      </Button>
                    </div>

                    <DetailGroup title="Identity">
                      <DetailRow
                        label="Legal name"
                        value={panVerification.verifiedName}
                      />
                      <DetailRow label="PAN" value={watchedPan || null} />
                      <DetailRow
                        label="Category"
                        value={panVerificationDetails.category}
                      />
                    </DetailGroup>

                    <Collapsible>
                      <CollapsibleTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="gap-1.5 px-0 text-muted-foreground hover:text-foreground"
                        >
                          Verification details
                          <ChevronDown className="h-4 w-4" aria-hidden />
                        </Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent className="pt-4 space-y-5">
                        <DetailGroup title="Name parts">
                          <DetailRow
                            label="First name"
                            value={panVerificationDetails.firstName}
                          />
                          <DetailRow
                            label="Middle name"
                            value={panVerificationDetails.middleName}
                          />
                          <DetailRow
                            label="Last name"
                            value={panVerificationDetails.lastName}
                          />
                        </DetailGroup>
                        <DetailGroup title="Tax metadata">
                          <DetailRow
                            label="Aadhaar seeding"
                            value={
                              panVerificationDetails.aadhaarSeedingStatus
                            }
                          />
                        </DetailGroup>
                        <DetailGroup title="Audit">
                          <div className="md:col-span-2">
                            <DetailRow
                              label="Verification reference"
                              value={panVerification.reference}
                              breakAll
                            />
                          </div>
                        </DetailGroup>
                      </CollapsibleContent>
                    </Collapsible>
                  </Card>
                )}

                {/* Company PAN — input / re-verify */}
                {showPanInput && (
                  <Card className="p-5 space-y-5">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <h4 className="font-semibold text-base leading-tight">
                          {isReVerifyingPan
                            ? "Re-verify company PAN"
                            : "Company PAN"}
                        </h4>
                        <p className="text-sm text-muted-foreground mt-1">
                          PAN is required for your company profile. Optionally
                          verify it with Setu to confirm the legal name on
                          record.
                        </p>
                      </div>
                      {isReVerifyingPan && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setIsReVerifyingPan(false);
                            setPanVerificationError(null);
                          }}
                          disabled={isStartingPanVerification}
                          className="shrink-0"
                        >
                          Cancel
                        </Button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="panNumber">
                        PAN number <span className="text-destructive">*</span>
                      </Label>
                      <div className="flex flex-col sm:flex-row sm:items-stretch gap-3">
                        <Input
                          id="panNumber"
                          placeholder="AAAAA0000A"
                          {...panRegisterRest}
                          ref={(el) => {
                            panRegisterRef(el);
                            panInputRef.current = el;
                          }}
                          disabled={isSubmitting || isStartingPanVerification}
                          className="uppercase tracking-wider sm:flex-1"
                          maxLength={10}
                          aria-invalid={Boolean(errors.panNumber)}
                        />
                        <Button
                          type="button"
                          onClick={handleStartPanVerification}
                          disabled={!canVerifyPan}
                          loading={isStartingPanVerification}
                          loadingText="Verifying..."
                          className="sm:shrink-0"
                        >
                          {isReVerifyingPan ? "Re-verify PAN" : "Verify PAN"}
                        </Button>
                      </div>
                      {errors.panNumber ? (
                        <p className="text-xs text-destructive">
                          {errors.panNumber.message}
                        </p>
                      ) : panGstMismatch ? (
                        <p className="text-xs text-destructive">
                          PAN does not match the PAN embedded in the GSTIN.
                        </p>
                      ) : panPrefillHint ? (
                        <p className="text-xs text-muted-foreground">
                          Extracted from GSTIN. Confirm or edit before saving.
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          10 characters, format AAAAA0000A.
                        </p>
                      )}
                    </div>

                    <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3">
                      <Checkbox
                        id="panConsent"
                        checked={panConsentGiven === "true"}
                        onCheckedChange={(checked) =>
                          setValue(
                            "panConsentGiven",
                            checked === true ? "true" : "false",
                            { shouldValidate: false, shouldDirty: true }
                          )
                        }
                        disabled={isSubmitting || isStartingPanVerification}
                        className="mt-0.5"
                      />
                      <Label
                        htmlFor="panConsent"
                        className="text-sm text-foreground font-normal leading-relaxed cursor-pointer"
                      >
                        I consent to TaskPilot sharing this company PAN with
                        Setu for verification with the Income Tax department.
                      </Label>
                    </div>

                    {panVerification.status === "failed" &&
                      !isStartingPanVerification && (
                        <div className="flex items-center gap-2 text-sm">
                          <ShieldAlert
                            className="h-4 w-4 text-destructive"
                            aria-hidden="true"
                          />
                          <span className="text-destructive">
                            {panVerificationError ||
                              "Verification failed. Please try again."}
                          </span>
                        </div>
                      )}
                    {(isStartingPanVerification ||
                      panVerification.status === "pending") && (
                      <div className="flex items-center gap-2 text-sm">
                        <LoadingSpinner
                          size="sm"
                          className="h-4 w-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="text-muted-foreground">
                          Verifying with Setu...
                        </span>
                      </div>
                    )}
                  </Card>
                )}

                {/* GSTIN verified identity */}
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
                            Verified GSTIN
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
                      {watchedPan &&
                        gstinMatchesPan(watchedGstin, watchedPan) && (
                          <DetailRow label="PAN" value={watchedPan} />
                        )}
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

                {/* GSTIN input */}
                {showIdentityInput && (
                  <Card className="p-5 space-y-5">
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <h4 className="font-semibold text-base leading-tight">
                          {isReVerifying
                            ? "Re-verify your GSTIN"
                            : "Verify GSTIN (optional)"}
                        </h4>
                        <p className="text-sm text-muted-foreground mt-1">
                          Enter your GSTIN to verify with the GST department via
                          Setu and auto-fill company name, trade name, and
                          principal address.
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
                      <Label htmlFor="gstNumber">GSTIN</Label>
                      <div className="flex flex-col sm:flex-row sm:items-stretch gap-3">
                        <Input
                          id="gstNumber"
                          placeholder="27AAICB3918J1CS"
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
                          15 characters, e.g. 27AAICB3918J1CS.
                        </p>
                      )}
                    </div>

                    {identityVerification.status === "failed" &&
                      !isStartingVerification && (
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
                        <LoadingSpinner
                          size="sm"
                          className="h-4 w-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="text-muted-foreground">
                          Verifying with Setu...
                        </span>
                      </div>
                    )}
                  </Card>
                )}

                {/* Branding & other */}
                <Card className="p-5 space-y-5">
                  <div>
                    <h4 className="font-semibold text-base">
                      Branding &amp; other
                    </h4>
                    <p className="text-sm text-muted-foreground mt-1">
                      Public-facing branding and business classification.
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

                  <div className="space-y-1.5">
                    <Label htmlFor="businessType">Business type</Label>
                    <Input
                      id="businessType"
                      placeholder="Software Development"
                      {...register("businessType")}
                      disabled={isSubmitting}
                    />
                  </div>
                </Card>
              </TabsContent>

              {/* Contact & Address tab */}
              <TabsContent value="contact" className="pt-3 space-y-4">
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

              <TabsContent value="statutory" className="pt-3">
                <CompanyStatutoryPanel
                  hasCompanyProfile={Boolean(companyProfileId)}
                />
              </TabsContent>

              <TabsContent value="features" className="pt-3">
                <CompanyFeaturesPanel
                  hasCompanyProfile={Boolean(companyProfileId)}
                />
              </TabsContent>

              {/* Subsidiaries tab */}
              <TabsContent value="subsidiaries" className="pt-3">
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
              <TabsContent value="branches" className="pt-3">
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
                className="h-5 w-5 text-amber-600 dark:text-amber-400"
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
