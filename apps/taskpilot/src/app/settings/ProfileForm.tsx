"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button"
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StickyFormLayout, FormActions } from "@/components/ui/sticky-form-layout";
import { LocationFields } from "@/components/location/LocationFields";
import { ProfileHero } from "@/components/profile/ProfileHero";
import { AppearanceSettings } from "@/components/theme/AppearanceSettings";
import { cn } from "@/lib/utils";
import { DEFAULT_COUNTRY } from "@/lib/location/countries";
import { toast } from "sonner";
import {
  User,
  Eye,
  EyeOff,
  ShieldAlert,
  CreditCard,
  FileText,
  Wallet,
  ChevronDown,
  AlertTriangle,
  Receipt,
  KeyRound,
} from "lucide-react";
import { ChangePasswordCard } from "@/components/auth/ChangePasswordCard";
import { MfaTotpEnrollCard } from "@/components/auth/MfaTotpEnrollCard";
import {
  profileSchema,
  profileFormDefaults,
  accountTypeOptions,
  accountHolderTypeOptions,
  type ProfileFormValues,
  type ProfileData,
} from "@/lib/validations";
import { apiClient } from "@/lib/api-client";
import { API } from "@/lib/api-paths";
import { API_ERRORS } from "@/lib/constants";
import {
  IdentityVerificationDetails,
  IdentityVerificationSummary,
} from "@/lib/identity/types";

const emptyIdentitySummary: IdentityVerificationSummary = {
  status: "unverified",
  provider: null,
  reference: null,
  verifiedAt: null,
  verifiedName: null,
  verifiedDob: null,
  verifiedGender: null,
  verifiedAddress: null,
  verifiedDocumentType: null,
};

const emptyIdentityDetails: IdentityVerificationDetails = {
  firstName: null,
  middleName: null,
  lastName: null,
  category: null,
  aadhaarSeedingStatus: null,
};

const PROFILE_TABS = [
  { value: "about", label: "About", icon: User },
  { value: "security", label: "Security", icon: KeyRound },
  { value: "bank", label: "Bank", icon: CreditCard },
  { value: "other", label: "Statutory", icon: FileText },
  { value: "payroll", label: "Payroll", icon: Wallet },
] as const;
type ProfileTab = (typeof PROFILE_TABS)[number]["value"];
const PROFILE_TAB_VALUES = PROFILE_TABS.map((t) => t.value) as readonly ProfileTab[];

const STATUTORY_ITEMS = [
  { title: "PF (Provident Fund)", description: "Employee Provident Fund details" },
  { title: "ESI (Employee State Insurance)", description: "Health insurance details" },
  { title: "PT (Professional Tax)", description: "Professional tax details" },
  { title: "GST (Goods and Services Tax)", description: "GST registration details" },
  { title: "IT (Income Tax)", description: "Income tax details" },
  { title: "KYC Documents", description: "KYC documents" },
] as const;

function formatVerificationDate(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleDateString();
}

type VerifyPanResponse = {
  ok: boolean;
  error?: string;
  identityVerification: IdentityVerificationSummary | null;
  identityVerificationDetails: IdentityVerificationDetails | null;
  displayName: string | null;
};

/**
 * Compute a simple profile-completeness score (0–100) based on filled
 * fields + identity verification.  Only used for the header indicator,
 * so a rough heuristic is fine.
 */
function computeCompleteness(
  values: ProfileFormValues,
  isVerified: boolean
): number {
  const fields: Array<string | null | undefined> = [
    values.jobTitle,
    values.department,
    values.phoneNumber,
    values.address,
    values.city,
    values.state,
    values.country,
    values.pinCode,
    values.bio,
    values.avatarUrl,
    values.bannerUrl,
    values.bankAccountNumber,
    values.ifscCode,
    values.accountType,
    values.accountHolderType,
  ];
  const filled = fields.filter(
    (v) => typeof v === "string" && v.trim().length > 0
  ).length;
  const verificationWeight = isVerified ? 3 : 0;
  const total = fields.length + 3;
  return Math.round(((filled + verificationWeight) / total) * 100);
}

interface ProfileFormProps {
  /**
   * When true, fills a flex parent so actions stay pinned while only the form
   * body scrolls. Parent must use flex column + min-h-0 + a height cap.
   */
  fillParent?: boolean;
  /** Cover photo spans the full content width (standalone profile). */
  fullBleedHero?: boolean;
}

export default function ProfileForm({
  fillParent = false,
  fullBleedHero = false,
}: ProfileFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [showAccountNumber, setShowAccountNumber] = useState<boolean>(false);
  const [showConfirmAccountNumber, setShowConfirmAccountNumber] =
    useState<boolean>(false);
  const [isStartingVerification, setIsStartingVerification] =
    useState<boolean>(false);
  const [isReVerifying, setIsReVerifying] = useState<boolean>(false);
  const [verifiedName, setVerifiedName] = useState<string>("");
  const [identityVerification, setIdentityVerification] =
    useState<IdentityVerificationSummary>(emptyIdentitySummary);
  const [identityVerificationDetails, setIdentityVerificationDetails] =
    useState<IdentityVerificationDetails>(emptyIdentityDetails);
  const [verificationError, setVerificationError] = useState<string | null>(
    null
  );
  const [confirmCancelOpen, setConfirmCancelOpen] = useState<boolean>(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: profileFormDefaults,
  });

  const watchedPan = watch("pan");
  const watchedBio = watch("bio") || "";
  const watchedAvatarUrl = watch("avatarUrl") || "";
  const watchedBannerUrl = watch("bannerUrl") || "";
  const consentGiven = watch("consentGiven");
  const watchedValues = watch();

  const panIsValid = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(
    (watchedPan ?? "").trim().toUpperCase()
  );
  const isVerified = identityVerification.status === "verified";
  const showIdentityInput = !isVerified || isReVerifying;
  const completeness = useMemo(
    () => computeCompleteness(watchedValues, isVerified),
    [watchedValues, isVerified]
  );

  // ---- URL-synced tab state ---------------------------------------------
  const rawTab = searchParams.get("tab");
  const activeTab: ProfileTab =
    rawTab && (PROFILE_TAB_VALUES as readonly string[]).includes(rawTab)
      ? (rawTab as ProfileTab)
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

  const applyProfile = (profile: ProfileData) => {
    setIdentityVerification(profile.identityVerification);
    setIdentityVerificationDetails(
      profile.identityVerificationDetails ?? emptyIdentityDetails
    );
    setEmail(profile.email);
    setVerifiedName(
      profile.identityVerification.status === "verified"
        ? profile.displayName || profile.identityVerification.verifiedName || ""
        : ""
    );
    setVerificationError(null);
    reset({
      displayName: profile.displayName || "",
      jobTitle: profile.jobTitle || "",
      department: profile.department || "",
      phoneNumber: profile.phoneNumber || "",
      address: profile.address || "",
      city: profile.city || "",
      state: profile.state || "",
      country: profile.country || "",
      pinCode: profile.pinCode || "",
      pan: profile.pan || "",
      consentGiven: (profile.consentGiven === "true" ? "true" : "false") as
        | "true"
        | "false",
      bio: profile.bio || "",
      avatarUrl: profile.avatarUrl || "",
      bannerUrl: profile.bannerUrl || "",
      bankAccountNumber: profile.bankAccountNumber || "",
      confirmBankAccountNumber: profile.bankAccountNumber || "",
      ifscCode: profile.ifscCode || "",
      accountType: profile.accountType || null,
      accountHolderType: profile.accountHolderType || null,
    });
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const data = await apiClient.get<{ ok: boolean; profile: ProfileData }>(
          API.PROFILE,
          API_ERRORS.PROFILE_LOAD
        );
        if (mounted) applyProfile(data.profile);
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

  const onSubmit = async (values: ProfileFormValues) => {
    try {
      // Display name is derived from PAN verification; media URLs are managed
      // by /api/profile/media. Strip both so Save never overwrites them.
      const {
        displayName: _ignored,
        confirmBankAccountNumber: _ignored2,
        avatarUrl: _ignored3,
        bannerUrl: _ignored4,
        ...rest
      } = values;
      void _ignored;
      void _ignored2;
      void _ignored3;
      void _ignored4;
      const data = await apiClient.patch<{ ok: boolean; profile: ProfileData }>(
        API.PROFILE,
        rest,
        API_ERRORS.PROFILE_UPDATE
      );
      applyProfile(data.profile);
      toast.success("Profile updated successfully");
    } catch (e) {
      toast.error(String(e));
    }
  };

  const doReload = async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<{ ok: boolean; profile: ProfileData }>(
        API.PROFILE,
        API_ERRORS.PROFILE_LOAD
      );
      applyProfile(data.profile);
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
      const panToVerify = (watchedPan ?? "").trim().toUpperCase();
      const data = await apiClient.post<VerifyPanResponse>(
        API.PROFILE_IDENTITY_VERIFICATION_START,
        { pan: panToVerify, consent: consentGiven === "true" },
        API_ERRORS.PROFILE_IDENTITY_VERIFICATION_START
      );

      if (data.identityVerification) {
        setIdentityVerification(data.identityVerification);
      }
      if (data.identityVerificationDetails) {
        setIdentityVerificationDetails(data.identityVerificationDetails);
      }
      if (data.displayName) {
        setVerifiedName(data.displayName);
      }
      setIsReVerifying(false);
      toast.success("PAN verified successfully.");
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setVerificationError(message);
      toast.error(message);
      try {
        const refreshed = await apiClient.get<{
          ok: boolean;
          profile: ProfileData;
        }>(API.PROFILE, API_ERRORS.PROFILE_LOAD);
        setIdentityVerification(refreshed.profile.identityVerification);
        setIdentityVerificationDetails(
          refreshed.profile.identityVerificationDetails ?? emptyIdentityDetails
        );
      } catch {
        // Ignore secondary refresh errors; primary failure already surfaced.
      }
    } finally {
      setIsStartingVerification(false);
    }
  };

  const verificationDate = formatVerificationDate(identityVerification.verifiedAt);

  if (loading) {
    return <LoadingOverlay message="Loading profile..." size="md" />;
  }

  const canVerify =
    panIsValid &&
    consentGiven === "true" &&
    !isStartingVerification &&
    !isSubmitting &&
    identityVerification.status !== "pending" &&
    showIdentityInput;

  const canSave = isDirty && !isSubmitting;

  return (
    <>
      <div
        className={
          fillParent
            ? cn(
                "flex h-full min-h-0 flex-col",
                fullBleedHero ? "gap-0" : "gap-4"
              )
            : "flex flex-col gap-4"
        }
      >
        <ProfileHero
          email={email}
          verifiedName={verifiedName}
          identityStatus={identityVerification.status}
          completeness={completeness}
          avatarUrl={watchedAvatarUrl}
          bannerUrl={watchedBannerUrl}
          disabled={isSubmitting}
          fullBleed={fullBleedHero}
          onAvatarChange={(url) =>
            setValue("avatarUrl", url, { shouldDirty: false })
          }
          onBannerChange={(url) =>
            setValue("bannerUrl", url, { shouldDirty: false })
          }
        />

        <form
          onSubmit={handleSubmit(onSubmit)}
          className={
            fillParent
              ? cn(
                  "flex min-h-0 flex-1 flex-col",
                  fullBleedHero && "px-4 pt-4 sm:px-6 lg:px-8 xl:px-10"
                )
              : undefined
          }
        >
          <StickyFormLayout
            fillParent={fillParent}
            showActionsBorder={activeTab !== "security"}
            actionsClassName={activeTab === "security" ? "hidden" : undefined}
            actions={
              activeTab === "security" ? null : (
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
              )
            }
          >
            <div className="space-y-4">
              {/* Tabbed Interface */}
              <Tabs
                value={activeTab}
                onValueChange={handleTabChange}
                className="w-full"
              >
              <div className="overflow-x-auto border-b [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                <TabsList className="w-max justify-start rounded-none h-auto p-0 bg-transparent">
                  {PROFILE_TABS.map(({ value, label, icon: Icon }) => (
                    <TabsTrigger
                      key={value}
                      value={value}
                      className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:text-primary data-[state=active]:font-semibold gap-2 px-3 pb-2 whitespace-nowrap sm:px-4"
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>

              {/* About Tab — two columns on large screens to use horizontal space */}
              <TabsContent value="about" className="pt-4">
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-5">
                  <div className="space-y-4">
                <ProfileSection
                  title="Role"
                  description="How you appear to teammates across boards and mentions."
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="jobTitle">Job title</Label>
                      <Input
                        id="jobTitle"
                        placeholder="e.g. Product Manager"
                        {...register("jobTitle")}
                        disabled={isSubmitting}
                      />
                      {errors.jobTitle && (
                        <p className="text-xs text-destructive">
                          {errors.jobTitle.message}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="department">Department</Label>
                      <Input
                        id="department"
                        placeholder="e.g. Engineering"
                        {...register("department")}
                        disabled={isSubmitting}
                      />
                      {errors.department && (
                        <p className="text-xs text-destructive">
                          {errors.department.message}
                        </p>
                      )}
                    </div>
                  </div>
                </ProfileSection>

                <ProfileSection
                  title="Contact"
                  description="How we and your organization can reach you."
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="phoneNumber">Mobile number</Label>
                      <Input
                        id="phoneNumber"
                        type="tel"
                        inputMode="tel"
                        placeholder="98765 43210"
                        {...register("phoneNumber")}
                        disabled={isSubmitting}
                      />
                      {errors.phoneNumber && (
                        <p className="text-xs text-destructive">
                          {errors.phoneNumber.message}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="email">Email</Label>
                      <Input
                        id="email"
                        type="email"
                        value={email}
                        readOnly
                        disabled
                        className="bg-muted"
                      />
                      <p className="text-xs text-muted-foreground">
                        Sign-in email — contact support to change
                      </p>
                    </div>
                  </div>
                </ProfileSection>

                <ProfileSection
                  title="Bio"
                  description="A short introduction shown with your profile."
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="bio">About you</Label>
                    <Textarea
                      id="bio"
                      placeholder="A few sentences about your role or focus…"
                      rows={4}
                      maxLength={500}
                      {...register("bio")}
                      disabled={isSubmitting}
                    />
                    <div className="flex items-center justify-between gap-2">
                      {errors.bio ? (
                        <p className="text-xs text-destructive">
                          {errors.bio.message}
                        </p>
                      ) : (
                        <span />
                      )}
                      <p
                        className="text-xs text-muted-foreground tabular-nums"
                        aria-live="polite"
                      >
                        {watchedBio.length}/500
                      </p>
                    </div>
                  </div>
                </ProfileSection>
                  </div>

                  <div className="space-y-4">
                <ProfileSection
                  title="Location"
                  description="Address and PIN. Enter your PIN to auto-fill city and state."
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="address">Address</Label>
                    <Textarea
                      id="address"
                      placeholder="Enter your address"
                      rows={2}
                      {...register("address")}
                      disabled={isSubmitting}
                    />
                    {errors.address && (
                      <p className="text-xs text-destructive">
                        {errors.address.message}
                      </p>
                    )}
                  </div>

                  <LocationFields
                    values={{
                      country: watch("country") || DEFAULT_COUNTRY,
                      state: watch("state") || "",
                      city: watch("city") || "",
                    }}
                    pinCode={watch("pinCode") || ""}
                    onPinCodeLookup={(result) => {
                      setValue("state", result.state, { shouldDirty: true });
                      setValue("city", result.city, { shouldDirty: true });
                      setValue("country", DEFAULT_COUNTRY, { shouldDirty: true });
                    }}
                    onPinLookupError={() => {
                      toast.error(
                        "Could not look up this PIN code. Check the number or enter city and state manually."
                      );
                    }}
                    onChange={(field, value) => {
                      if (field === "pinCode") {
                        setValue("pinCode", value, {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                        return;
                      }
                      setValue(field, value, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                    }}
                    onBlur={() => {}}
                    errors={{
                      country: errors.country?.message,
                      state: errors.state?.message,
                      city: errors.city?.message,
                      pinCode: errors.pinCode?.message,
                    }}
                    touched={{
                      country: Boolean(errors.country),
                      state: Boolean(errors.state),
                      city: Boolean(errors.city),
                      pinCode: Boolean(errors.pinCode),
                    }}
                    disabled={isSubmitting}
                  />
                </ProfileSection>

                {isVerified && !isReVerifying && (
                  <ProfileSection
                    title="Verified identity"
                    description={
                      verificationDate
                        ? `Auto-filled from your PAN via Setu. Verified on ${verificationDate}.`
                        : "Auto-filled from your PAN via Setu."
                    }
                    action={
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setIsReVerifying(true);
                          setVerificationError(null);
                        }}
                        disabled={isSubmitting || isStartingVerification}
                      >
                        Re-verify
                      </Button>
                    }
                  >
                    <DetailGroup title="Name">
                      <DetailRow
                        label="Full name"
                        value={identityVerification.verifiedName}
                      />
                      <DetailRow label="PAN" value={watchedPan || null} />
                    </DetailGroup>

                    <Collapsible className="pt-2">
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
                            value={identityVerificationDetails.firstName}
                          />
                          <DetailRow
                            label="Middle name"
                            value={identityVerificationDetails.middleName}
                          />
                          <DetailRow
                            label="Last name"
                            value={identityVerificationDetails.lastName}
                          />
                        </DetailGroup>
                        <DetailGroup title="Tax metadata">
                          <DetailRow
                            label="Category"
                            value={identityVerificationDetails.category}
                          />
                          <DetailRow
                            label="Aadhaar seeding"
                            value={
                              identityVerificationDetails.aadhaarSeedingStatus
                            }
                          />
                          <DetailRow
                            label="Document type"
                            value={
                              identityVerification.verifiedDocumentType || "PAN"
                            }
                          />
                        </DetailGroup>
                        <DetailGroup title="Audit">
                          <div className="md:col-span-2">
                            <DetailRow
                              label="Verification reference"
                              value={identityVerification.reference}
                              breakAll
                            />
                          </div>
                        </DetailGroup>
                      </CollapsibleContent>
                    </Collapsible>
                  </ProfileSection>
                )}

                {showIdentityInput && (
                  <ProfileSection
                    title={isReVerifying ? "Re-verify your PAN" : "Verify your identity"}
                    description="Enter your PAN and give consent. We verify with the Income Tax department via Setu and auto-fill your verified name."
                    action={
                      isReVerifying ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setIsReVerifying(false);
                            setVerificationError(null);
                          }}
                          disabled={isStartingVerification}
                        >
                          Cancel
                        </Button>
                      ) : undefined
                    }
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="pan">
                        PAN <span className="text-destructive">*</span>
                      </Label>
                      <div className="flex flex-col sm:flex-row sm:items-stretch gap-3">
                        <Input
                          id="pan"
                          placeholder="ABCDE1234F"
                          {...register("pan", {
                            onChange: (e) => {
                              const next = e.target.value.toUpperCase();
                              if (next !== e.target.value) {
                                setValue("pan", next, { shouldValidate: true });
                              }
                            },
                          })}
                          disabled={isSubmitting}
                          className="uppercase tracking-wider sm:flex-1"
                          maxLength={10}
                          aria-invalid={Boolean(errors.pan)}
                        />
                        <Button
                          type="button"
                          onClick={handleStartIdentityVerification}
                          disabled={!canVerify}
                          loading={isStartingVerification}
                          loadingText="Verifying..."
                          className="sm:shrink-0"
                        >
                          {isReVerifying ? "Re-verify PAN" : "Verify PAN"}
                        </Button>
                      </div>
                      {errors.pan ? (
                        <p className="text-xs text-destructive">
                          {errors.pan.message}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          10 characters, format ABCDE1234F.
                        </p>
                      )}
                    </div>

                    <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3">
                      <Checkbox
                        id="consent"
                        checked={consentGiven === "true"}
                        onCheckedChange={(checked) =>
                          setValue(
                            "consentGiven",
                            checked === true ? "true" : "false",
                            { shouldValidate: false, shouldDirty: true }
                          )
                        }
                        disabled={isSubmitting}
                        className="mt-0.5"
                      />
                      <Label
                        htmlFor="consent"
                        className="text-sm text-foreground font-normal leading-relaxed cursor-pointer"
                      >
                        I consent to TaskPilot sharing my PAN with Setu for the
                        purpose of identity verification and accept the related
                        statutory compliance terms.
                      </Label>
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
                  </ProfileSection>
                )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="security" className="pt-4">
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-5">
                  <div className="space-y-4">
                <AppearanceSettings />
                <ProfileSection
                  title="Password"
                  description="Change your password while signed in. If you forgot it, use Reset by email from the form below."
                >
                  {email ? (
                    <ChangePasswordCard email={email} />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Load your profile to manage password settings.
                    </p>
                  )}
                </ProfileSection>
                  </div>
                  <div className="space-y-4">
                <ProfileSection
                  title="Two-step verification"
                  description="Optional authenticator app. Password, phone, and social login still work as the first step."
                >
                  <MfaTotpEnrollCard />
                </ProfileSection>
                  </div>
                </div>
              </TabsContent>

              {/* Bank Details Tab */}
              <TabsContent value="bank" className="pt-4">
                <ProfileSection
                  title="Bank account"
                  description="Used for payroll and reimbursements. Account numbers are stored securely."
                >
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="bankAccountNumber">
                      Bank account number
                    </Label>
                    <div className="relative">
                      <Input
                        id="bankAccountNumber"
                        type={showAccountNumber ? "text" : "password"}
                        placeholder="Enter account number"
                        {...register("bankAccountNumber")}
                        disabled={isSubmitting}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setShowAccountNumber(!showAccountNumber)
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        aria-label={
                          showAccountNumber
                            ? "Hide account number"
                            : "Show account number"
                        }
                      >
                        {showAccountNumber ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    {errors.bankAccountNumber && (
                      <p className="text-xs text-destructive">
                        {errors.bankAccountNumber.message}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="confirmBankAccountNumber">
                      Confirm account number
                    </Label>
                    <div className="relative">
                      <Input
                        id="confirmBankAccountNumber"
                        type={showConfirmAccountNumber ? "text" : "password"}
                        placeholder="Re-enter account number"
                        {...register("confirmBankAccountNumber")}
                        disabled={isSubmitting}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setShowConfirmAccountNumber(
                            !showConfirmAccountNumber
                          )
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        aria-label={
                          showConfirmAccountNumber
                            ? "Hide account number"
                            : "Show account number"
                        }
                      >
                        {showConfirmAccountNumber ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    {errors.confirmBankAccountNumber && (
                      <p className="text-xs text-destructive">
                        {errors.confirmBankAccountNumber.message}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ifscCode">IFSC code</Label>
                    <Input
                      id="ifscCode"
                      placeholder="Enter IFSC code"
                      {...register("ifscCode")}
                      disabled={isSubmitting}
                      className="uppercase"
                      maxLength={11}
                    />
                    <p className="text-xs text-muted-foreground">
                      11 characters, format SBIN0001234.
                    </p>
                    {errors.ifscCode && (
                      <p className="text-xs text-destructive">
                        {errors.ifscCode.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="accountType">Account type</Label>
                    <Select
                      value={watch("accountType") || ""}
                      onValueChange={(value) =>
                        setValue(
                          "accountType",
                          value as "savings" | "current" | "salary",
                          { shouldDirty: true }
                        )
                      }
                      disabled={isSubmitting}
                    >
                      <SelectTrigger id="accountType">
                        <SelectValue placeholder="Select account type" />
                      </SelectTrigger>
                      <SelectContent>
                        {accountTypeOptions.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type.charAt(0).toUpperCase() + type.slice(1)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {errors.accountType && (
                      <p className="text-xs text-destructive">
                        {errors.accountType.message}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label>Account holder type</Label>
                    <RadioGroup
                      value={watch("accountHolderType") || ""}
                      onValueChange={(value) =>
                        setValue(
                          "accountHolderType",
                          value as "primary" | "joint",
                          { shouldDirty: true }
                        )
                      }
                      className="flex items-center gap-6 h-10"
                      disabled={isSubmitting}
                    >
                      {accountHolderTypeOptions.map((type) => (
                        <div key={type} className="flex items-center gap-2">
                          <RadioGroupItem
                            value={type}
                            id={`accountHolderType-${type}`}
                          />
                          <Label
                            htmlFor={`accountHolderType-${type}`}
                            className="font-normal cursor-pointer"
                          >
                            {type.charAt(0).toUpperCase() + type.slice(1)}
                          </Label>
                        </div>
                      ))}
                    </RadioGroup>
                    {errors.accountHolderType && (
                      <p className="text-xs text-destructive">
                        {errors.accountHolderType.message}
                      </p>
                    )}
                  </div>
                </div>
                </ProfileSection>
              </TabsContent>

              {/* Other Details Tab */}
              <TabsContent value="other" className="pt-4">
                <ProfileSection
                  title="Statutory & Compliance Details"
                  description="Employee provident fund, health insurance, and statutory registration numbers"
                >
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="uanNumber">PF Universal Account Number (UAN)</Label>
                      <Input
                        id="uanNumber"
                        placeholder="12-digit UAN number"
                        {...register("uanNumber" as any)}
                        disabled={isSubmitting}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="esiNumber">Employee State Insurance (ESI) IP Number</Label>
                      <Input
                        id="esiNumber"
                        placeholder="17-digit ESI IP number"
                        {...register("esiNumber" as any)}
                        disabled={isSubmitting}
                      />
                    </div>
                  </div>
                </ProfileSection>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 mt-4">
                {STATUTORY_ITEMS.map((item) => (
                  <Card
                    key={item.title}
                    className="p-0 py-0 gap-0"
                  >
                    <div className="flex items-center justify-between p-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-medium truncate">
                            {item.title}
                          </h4>
                          <Badge variant="outline" className="text-[10px] text-emerald-600 border-emerald-300">
                            Active
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground mt-0.5 truncate">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  </Card>
                ))}
                </div>
              </TabsContent>

              {/* Payroll Details Tab */}
              <TabsContent value="payroll" className="pt-6">
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
                    <Receipt
                      className="h-8 w-8 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="font-semibold text-lg mb-2">
                    Payroll details
                  </h3>
                  <p className="text-sm text-muted-foreground max-w-sm">
                    Payroll information will live here soon — slips, tax
                    summaries, and related details in one place.
                  </p>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        </StickyFormLayout>
        </form>
      </div>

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
              You have unsaved edits to your profile. Cancelling will revert
              them to the last saved values.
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
    </>
  );
}

function ProfileSection({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-xl border border-border/80 bg-card/40 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold leading-tight">{title}</h4>
          {description ? (
            <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children}
    </section>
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
