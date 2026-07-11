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
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Progress } from "@/components/ui/progress";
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
import { DEFAULT_COUNTRY } from "@/lib/location/countries";
import { toast } from "sonner";
import {
  User,
  Eye,
  EyeOff,
  ShieldCheck,
  ShieldAlert,
  Clock3,
  Lock,
  CreditCard,
  FileText,
  Wallet,
  ChevronRight,
  AlertTriangle,
  Receipt,
  KeyRound,
} from "lucide-react";
import { ChangePasswordCard } from "@/components/auth/ChangePasswordCard";
import {
  profileSchema,
  profileFormDefaults,
  getInitials,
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

function getVerificationBadgeVariant(
  status: IdentityVerificationSummary["status"]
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

function getVerificationLabel(status: IdentityVerificationSummary["status"]) {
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
    values.phoneNumber,
    values.address,
    values.city,
    values.state,
    values.country,
    values.pinCode,
    values.bio,
    values.avatarUrl,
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

export default function ProfileForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [avatarPreview, setAvatarPreview] = useState<string>("");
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

  const watchedAvatarUrl = watch("avatarUrl");
  const watchedPan = watch("pan");
  const consentGiven = watch("consentGiven");
  const watchedValues = watch();

  const panIsValid = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(
    (watchedPan ?? "").trim().toUpperCase()
  );
  const isVerified = identityVerification.status === "verified";
  const showIdentityInput = !isVerified || isReVerifying;
  const headerName = verifiedName || "Unverified user";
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

  useEffect(() => {
    if (watchedAvatarUrl && /^https?:\/\/.+/.test(watchedAvatarUrl)) {
      setAvatarPreview(watchedAvatarUrl);
    } else {
      setAvatarPreview("");
    }
  }, [watchedAvatarUrl]);

  const applyProfile = (profile: ProfileData) => {
    setIdentityVerification(profile.identityVerification);
    setIdentityVerificationDetails(
      profile.identityVerificationDetails ?? emptyIdentityDetails
    );
    setEmail(profile.email);
    setAvatarPreview(profile.avatarUrl || "");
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
      // Display name is derived from PAN verification on the server.
      // Strip it from the payload so stale client values never overwrite it.
      const { displayName: _ignored, confirmBankAccountNumber: _ignored2, ...rest } = values;
      void _ignored;
      void _ignored2;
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
      <form onSubmit={handleSubmit(onSubmit)} className="h-full">
        <StickyFormLayout
          maxHeight="calc(100vh - 220px)"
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
          <div className="space-y-5">
            {/* Compact profile summary */}
            <div className="flex items-center gap-4 rounded-xl border border-border/80 bg-card/60 px-4 py-3">
              <Avatar className="h-14 w-14 shrink-0 border">
                {avatarPreview ? (
                  <AvatarImage src={avatarPreview} alt="Avatar" />
                ) : null}
                <AvatarFallback className="text-lg">
                  {verifiedName ? (
                    getInitials(verifiedName)
                  ) : (
                    <User className="h-6 w-6" aria-hidden="true" />
                  )}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3
                    className={`font-semibold truncate ${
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
                <p className="text-sm text-muted-foreground truncate">
                  {email || "—"}
                  {verificationDate && isVerified ? (
                    <span className="ml-2 text-xs">
                      · Verified on {verificationDate}
                    </span>
                  ) : null}
                </p>
                <div className="flex items-center gap-3 pt-1">
                  <Progress
                    value={completeness}
                    className="h-1.5 flex-1 max-w-[260px]"
                    aria-label="Profile completeness"
                  />
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {completeness}% complete
                  </span>
                </div>
              </div>
            </div>

            {/* Tabbed Interface */}
            <Tabs
              value={activeTab}
              onValueChange={handleTabChange}
              className="w-full"
            >
              <div className="border-b overflow-x-auto">
                <TabsList className="w-max justify-start rounded-none h-auto p-0 bg-transparent">
                  {PROFILE_TABS.map(({ value, label, icon: Icon }) => (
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

              {/* About Tab: contact first, then identity */}
              <TabsContent value="about" className="pt-5 space-y-6">
                <ProfileSection
                  title="Contact & location"
                  description="Phone, address, and PIN code. Enter your PIN to auto-fill city and state."
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="phoneNumber">Mobile number</Label>
                      <Input
                        id="phoneNumber"
                        type="tel"
                        placeholder="9999999999"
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
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="address">Address</Label>
                    <Textarea
                      id="address"
                      placeholder="Enter your address"
                      rows={3}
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

                  <div className="space-y-1.5">
                    <Label htmlFor="avatarUrl">Avatar URL</Label>
                    <Input
                      id="avatarUrl"
                      placeholder="https://..."
                      {...register("avatarUrl")}
                      disabled={isSubmitting}
                    />
                    {errors.avatarUrl && (
                      <p className="text-xs text-destructive">
                        {errors.avatarUrl.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="bio">Bio</Label>
                    <Textarea
                      id="bio"
                      placeholder="Short bio"
                      rows={3}
                      {...register("bio")}
                      disabled={isSubmitting}
                    />
                    {errors.bio && (
                      <p className="text-xs text-destructive">
                        {errors.bio.message}
                      </p>
                    )}
                  </div>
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

                    {/* Tax metadata */}
                    <DetailGroup title="Tax metadata">
                      <DetailRow
                        label="Category"
                        value={identityVerificationDetails.category}
                      />
                      <DetailRow
                        label="Aadhaar seeding"
                        value={identityVerificationDetails.aadhaarSeedingStatus}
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

                    {/* Verification error surfaced inline (status already in header badge) */}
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
              </TabsContent>

              <TabsContent value="security" className="pt-5 space-y-6">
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
              </TabsContent>

              {/* Bank Details Tab */}
              <TabsContent value="bank" className="pt-5">
                <ProfileSection
                  title="Bank account"
                  description="Used for payroll and reimbursements. Account numbers are stored securely."
                >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="bankAccountNumber">
                      Bank account number{" "}
                      <span className="text-destructive">*</span>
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
                      Confirm account number{" "}
                      <span className="text-destructive">*</span>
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
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="accountType">
                      Account type <span className="text-destructive">*</span>
                    </Label>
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
                    <Label>
                      Account holder type{" "}
                      <span className="text-destructive">*</span>
                    </Label>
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

                <div className="space-y-1.5">
                  <Label htmlFor="ifscCode">
                    IFSC code <span className="text-destructive">*</span>
                  </Label>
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
                </ProfileSection>
              </TabsContent>

              {/* Other Details Tab */}
              <TabsContent value="other" className="pt-6 space-y-3">
                <p className="text-sm text-muted-foreground mb-4">
                  Statutory compliance and tax details. These sections are
                  under development and will be available soon.
                </p>

                {STATUTORY_ITEMS.map((item) => (
                  <Card
                    key={item.title}
                    aria-disabled="true"
                    className="p-0 py-0 gap-0 opacity-70"
                  >
                    <div className="flex items-center justify-between p-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-medium truncate">
                            {item.title}
                          </h4>
                          <Badge variant="secondary" className="text-[10px]">
                            Coming soon
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground mt-0.5 truncate">
                          {item.description}
                        </p>
                      </div>
                      <ChevronRight
                        className="h-5 w-5 text-muted-foreground shrink-0"
                        aria-hidden="true"
                      />
                    </div>
                  </Card>
                ))}

                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/20 p-4 mt-6">
                  <AlertTriangle
                    className="h-4 w-4 text-amber-700 dark:text-amber-200 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <p className="text-sm text-amber-800 dark:text-amber-200">
                    <span className="font-medium">Note:</span> These details
                    are used for statutory compliance and payroll processing.
                    Please ensure all information is accurate and up to date.
                  </p>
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
                    Payroll information management is coming soon. You&apos;ll
                    be able to view and manage your payroll details here.
                  </p>
                </div>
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
    <section className="rounded-xl border border-border/80 bg-card/40 p-5 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="font-semibold text-base leading-tight">{title}</h4>
          {description ? (
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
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
