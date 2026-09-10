"use client";

import { useEffect, useState, useCallback, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { toast } from "sonner";
import {
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  User,
  LayoutDashboard,
  Rocket,
  type LucideIcon,
} from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { OnboardingStepIndicator } from "@/components/onboarding/OnboardingStepIndicator";
import { OptionalFormSection } from "@/components/onboarding/OptionalFormSection";
import { Button } from "@/components/ui/button";
import { LoadingOverlay } from "@/components/ui/loading-overlay";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { StickyFormLayout } from "@/components/ui/sticky-form-layout";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { formatDisplayName } from "@/lib/format-display-name";
import { useFormValidation, type FieldConfig } from "@/lib/hooks/useFormValidation";
import {
  validateName,
  validatePhone,
  validatePinCode,
  validateOptionalText,
} from "@/lib/validations/form-validation";
import {
  validateCity,
  validateCountry,
  validateState,
} from "@/lib/location/validate-location";
import { DEFAULT_COUNTRY } from "@/lib/location/countries";
import { LocationFields } from "@/components/location/LocationFields";
import { OptionalMfaEnrollPrompt } from "@/components/auth/OptionalMfaEnrollPrompt";
import type { ProfileData } from "@/lib/validations/profile";
import { cn } from "@/lib/utils";

function mergeSavedProfileIntoForm(
  prev: ProfileFormData,
  saved: ProfileData | null | undefined,
  metadata: Record<string, unknown>,
  oauthDisplayName: string
): ProfileFormData {
  const metaPhone =
    typeof metadata.phone_number === "string" ? metadata.phone_number : "";
  const metaPin =
    typeof metadata.pin_code === "string" ? metadata.pin_code : "";

  return {
    ...prev,
    displayName:
      (saved?.displayName && saved.displayName.trim()) ||
      oauthDisplayName ||
      prev.displayName,
    phoneNumber: saved?.phoneNumber?.trim() || metaPhone || prev.phoneNumber,
    pinCode: saved?.pinCode?.trim() || metaPin || prev.pinCode,
    city: saved?.city?.trim() || (metadata.city as string) || prev.city,
    state: saved?.state?.trim() || (metadata.state as string) || prev.state,
    country:
      saved?.country?.trim() ||
      (metadata.country as string) ||
      prev.country ||
      DEFAULT_COUNTRY,
    jobTitle: saved?.jobTitle?.trim() || prev.jobTitle,
    department: saved?.department?.trim() || prev.department,
    bio: saved?.bio?.trim() || prev.bio,
  };
}

type Step = "loading" | "welcome" | "profile" | "complete";

interface UserInfo {
  email: string;
  displayName: string;
  avatarUrl?: string;
}

interface ProfileFormData {
  displayName: string;
  phoneNumber: string;
  pinCode: string;
  city: string;
  state: string;
  country: string;
  jobTitle: string;
  department: string;
  bio: string;
}

const ONBOARDING_CARD_CLASS =
  "w-full border-white/50 bg-card/95 shadow-xl backdrop-blur-md md:border-border/60 md:bg-card";

/** Keeps long profile forms within the viewport with visible action buttons */
const ONBOARDING_PROFILE_CARD_CLASS =
  "flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-h-[calc(100dvh-2.5rem)]";

const formValidators: Partial<Record<keyof ProfileFormData, FieldConfig>> = {
  displayName: { validator: (v) => validateName(v as string, "Name") },
  phoneNumber: { validator: (v) => validatePhone(v as string) },
  pinCode: { validator: (v) => validatePinCode(v as string) },
  country: { validator: (v) => validateCountry(v as string) },
  state: {
    validator: (v, all) =>
      validateState(v as string, (all?.country as string) || DEFAULT_COUNTRY),
    dependsOn: ["country"],
  },
  city: {
    validator: (v, all) =>
      validateCity(v as string, (all?.country as string) || DEFAULT_COUNTRY),
    dependsOn: ["country"],
  },
  jobTitle: { validator: (v) => validateOptionalText(v as string, "Job Title") },
  department: { validator: (v) => validateOptionalText(v as string, "Department") },
  bio: { validator: (v) => validateOptionalText(v as string, "Bio", 500) },
};

const initialFormData: ProfileFormData = {
  displayName: "",
  phoneNumber: "",
  pinCode: "",
  city: "",
  state: "",
  country: DEFAULT_COUNTRY,
  jobTitle: "",
  department: "",
  bio: "",
};

function getOnboardingStepNumber(step: Step): 1 | 2 | 3 | null {
  if (step === "welcome") return 1;
  if (step === "profile") return 2;
  if (step === "complete") return 3;
  return null;
}

function ChecklistItem({
  icon: Icon,
  title,
  description,
  status = "pending",
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  status?: "done" | "current" | "pending";
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ring-1",
          status === "done" &&
            "bg-green-500/10 ring-green-500/25 text-green-600 dark:text-green-400",
          status === "current" &&
            "bg-primary/10 ring-primary/20 text-primary",
          status === "pending" &&
            "bg-muted/80 ring-border/60 text-muted-foreground"
        )}
      >
        {status === "done" ? (
          <CheckCircle2 className="h-5 w-5" aria-hidden />
        ) : (
          <Icon className="h-5 w-5" aria-hidden />
        )}
      </span>
      <div className="min-w-0 space-y-0.5">
        <p className="font-medium leading-snug">{title}</p>
        <p className="text-sm text-muted-foreground leading-relaxed">{description}</p>
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  const [step, setStep] = useState<Step>("loading");
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [locationOpen, setLocationOpen] = useState(true);
  const [professionalOpen, setProfessionalOpen] = useState(false);
  const router = useRouter();

  const {
    values: formData,
    errors,
    touched,
    setValue,
    handleBlur,
    validateAll,
    firstErrorField,
    setValues,
  } = useFormValidation({
    initialValues: initialFormData,
    validators: formValidators,
  });

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { name, value } = e.target;
      setValue(name as keyof ProfileFormData, value);
    },
    [setValue]
  );

  const handleFieldBlur = useCallback(
    (fieldName: keyof ProfileFormData) => () => {
      handleBlur(fieldName);
    },
    [handleBlur]
  );

  const applyPinLookup = useCallback(
    (result: { city: string; state: string }) => {
      setValue("state", result.state);
      setValue("city", result.city);
      setValue("country", DEFAULT_COUNTRY);
      setLocationOpen(true);
    },
    [setValue]
  );

  const handlePinLookupError = useCallback(() => {
    toast.error(
      "Could not look up this PIN code. Check the number or enter city and state manually."
    );
  }, []);

  const focusFirstError = useCallback(() => {
    if (!firstErrorField) return;

    const field = firstErrorField as string;
    if (["pinCode", "city", "state", "country"].includes(field)) {
      setLocationOpen(true);
    }
    if (["jobTitle", "department", "bio"].includes(field)) {
      setProfessionalOpen(true);
    }

    requestAnimationFrame(() => {
      const el = document.getElementById(field);
      el?.focus();
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, [firstErrorField]);

  useEffect(() => {
    async function fetchUserInfo() {
      try {
        const supabase = createSupabaseBrowser();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        let savedProfile: ProfileData | null = null;
        try {
          const profileRes = await fetch("/api/profile", { cache: "no-store" });
          if (profileRes.ok) {
            const profileJson = (await profileRes.json()) as {
              ok?: boolean;
              profile?: ProfileData;
            };
            if (profileJson.ok && profileJson.profile) {
              savedProfile = profileJson.profile;
            }
          }
        } catch {
          // Profile may not exist yet for brand-new users
        }

        if (user?.email) {
          const metadata = user.user_metadata || {};
          const rawName =
            metadata.display_name ||
            metadata.full_name ||
            metadata.name ||
            user.email.split("@")[0];
          const displayName = formatDisplayName(String(rawName));

          setUserInfo({
            email: user.email,
            displayName,
            avatarUrl: metadata.avatar_url || metadata.picture,
          });

          setValues((prev) =>
            mergeSavedProfileIntoForm(prev, savedProfile, metadata, displayName)
          );

          const hasLocation =
            savedProfile?.pinCode ||
            savedProfile?.city ||
            savedProfile?.state;
          if (hasLocation) {
            setLocationOpen(true);
          }
        }
      } catch (error) {
        console.error("Failed to fetch user info:", error);
      } finally {
        setStep("welcome");
      }
    }

    fetchUserInfo();
  }, [setValues]);

  async function handleProfileSubmit(e?: FormEvent) {
    if (e) e.preventDefault();

    const isValid = validateAll();
    if (!isValid) {
      focusFirstError();
      toast.error("Please fix the errors in the form");
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: formData.displayName as string,
          phoneNumber: formData.phoneNumber || null,
          pinCode: formData.pinCode || null,
          city: formData.city || null,
          state: formData.state || null,
          country: formData.country || null,
          jobTitle: formData.jobTitle || null,
          department: formData.department || null,
          bio: formData.bio || null,
        }),
      });

      if (!res.ok) {
        const error = await res.json();
        toast.error(error.error || "Failed to update profile");
        setIsLoading(false);
        return;
      }

      const data = (await res.json()) as { ok?: boolean; profile?: ProfileData };
      if (data.ok && data.profile) {
        setValues((prev) =>
          mergeSavedProfileIntoForm(
            prev,
            data.profile,
            {},
            (formData.displayName as string) || ""
          )
        );
      }

      toast.success("Profile updated successfully!");
      setStep("complete");
    } catch {
      toast.error("Failed to update profile");
    } finally {
      setIsLoading(false);
    }
  }

  function handleSkip() {
    setStep("complete");
  }

  function goToDashboard() {
    router.push("/dashboard");
  }

  const stepNumber = getOnboardingStepNumber(step);
  const formattedWelcomeName = userInfo?.displayName
    ? formatDisplayName(userInfo.displayName)
    : null;

  if (step === "loading") {
    return (
      <AuthLayout embedded contentClassName="max-w-lg">
        <Card className={ONBOARDING_CARD_CLASS}>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <LoadingOverlay
              message="Setting up your account..."
              size="lg"
              className="py-0"
            />
          </CardContent>
        </Card>
      </AuthLayout>
    );
  }

  return (
    <>
    <OptionalMfaEnrollPrompt />
    <AuthLayout
      embedded
      className={
        step === "profile"
          ? "min-h-0 justify-center py-4 sm:py-6 md:h-full md:max-h-full md:overflow-hidden"
          : undefined
      }
      contentClassName={
        step === "profile"
          ? "max-w-2xl flex max-h-full min-h-0 w-full flex-col"
          : "max-w-lg"
      }
    >
      <Card
        className={cn(
          ONBOARDING_CARD_CLASS,
          step === "profile" && ONBOARDING_PROFILE_CARD_CLASS
        )}
      >
        {stepNumber !== null && step !== "complete" && (
          <div className="shrink-0 px-6 pt-6">
            <OnboardingStepIndicator currentStep={stepNumber} />
          </div>
        )}

        {step === "welcome" && (
          <>
            <CardHeader className="text-center pb-2" data-tour="onboarding-welcome">
              {userInfo?.avatarUrl ? (
                <Image
                  src={userInfo.avatarUrl}
                  alt=""
                  width={64}
                  height={64}
                  className="mx-auto mb-4 h-16 w-16 rounded-full object-cover ring-2 ring-primary/15"
                />
              ) : (
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 ring-2 ring-primary/15">
                  <Rocket className="h-8 w-8 text-primary" aria-hidden />
                </div>
              )}
              <CardTitle className="text-2xl font-semibold tracking-tight">
                Welcome
                {formattedWelcomeName ? `, ${formattedWelcomeName}` : " to TaskPilot"}!
              </CardTitle>
              <CardDescription className="text-base">
                Your account is ready. A quick profile helps your team recognize you.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4" data-tour="onboarding-checklist">
                <ChecklistItem
                  icon={CheckCircle2}
                  title="Account created"
                  description={
                    userInfo?.email
                      ? `Signed in as ${userInfo.email}`
                      : "Your account is ready to use"
                  }
                  status="done"
                />
                <ChecklistItem
                  icon={User}
                  title="Complete your profile"
                  description="Name, phone, PIN, and optional location & work info"
                  status="current"
                />
                <ChecklistItem
                  icon={LayoutDashboard}
                  title="Open your workspace"
                  description="Create boards and invite teammates anytime from settings"
                  status="pending"
                />
              </div>

              <div className="flex gap-3" data-tour="onboarding-actions">
                <Button variant="outline" onClick={handleSkip} className="flex-1">
                  Skip for now
                </Button>
                <Button onClick={() => setStep("profile")} className="flex-1">
                  Continue
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </>
        )}

        {step === "profile" && (
          <>
            <CardHeader className="shrink-0 space-y-1 pb-2">
              <CardTitle className="text-2xl font-semibold tracking-tight">
                Complete your profile
              </CardTitle>
              <CardDescription>
                Fill in your details for{" "}
                {process.env.NEXT_PUBLIC_APP_NAME || "TaskPilot"}. You can update
                these later in settings.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col pb-4">
              <form
                onSubmit={handleProfileSubmit}
                aria-label="Complete profile form"
                noValidate
                className="flex min-h-0 flex-1 flex-col"
              >
                <StickyFormLayout
                  fillParent
                  actionsClassName="bg-card/95 backdrop-blur-sm px-1 -mx-1"
                  actions={
                    <div className="space-y-2">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setStep("welcome")}
                          disabled={isLoading}
                          className="w-full sm:w-auto sm:shrink-0"
                        >
                          <ArrowLeft className="mr-2 h-4 w-4" />
                          Back
                        </Button>
                        <Button
                          type="submit"
                          loading={isLoading}
                          loadingText="Saving..."
                          disabled={isLoading}
                          className="flex-1"
                        >
                          Save & continue
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </Button>
                      </div>
                      <Button
                        type="button"
                        variant="link"
                        onClick={handleSkip}
                        disabled={isLoading}
                        className="h-auto w-full py-0 text-muted-foreground"
                      >
                        Skip for now
                      </Button>
                    </div>
                  }
                >
                  <div className="space-y-6">
                    <div aria-live="assertive" aria-atomic="true" className="sr-only">
                      {Object.values(errors).filter(Boolean).length > 0 &&
                        `Form has ${Object.values(errors).filter(Boolean).length} errors`}
                    </div>

                    <fieldset className="space-y-4">
                      <legend className="text-sm font-medium text-muted-foreground mb-2">
                        Account information
                      </legend>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FormField
                          id="displayName"
                          label="Name"
                          required
                          error={errors.displayName}
                          touched={touched.displayName}
                          showSuccess
                          disabled={isLoading}
                        >
                          <Input
                            name="displayName"
                            type="text"
                            placeholder="John Doe"
                            value={formData.displayName as string}
                            onChange={handleChange}
                            onBlur={handleFieldBlur("displayName")}
                            autoComplete="name"
                            autoFocus
                            disabled={isLoading}
                          />
                        </FormField>

                        <FormField
                          id="phoneNumber"
                          label="Phone number"
                          required
                          error={errors.phoneNumber}
                          touched={touched.phoneNumber}
                          showSuccess
                          disabled={isLoading}
                          hint="Include country code (e.g., +91)"
                        >
                          <Input
                            name="phoneNumber"
                            type="tel"
                            inputMode="tel"
                            placeholder="+91 90000 00000"
                            value={formData.phoneNumber as string}
                            onChange={handleChange}
                            onBlur={handleFieldBlur("phoneNumber")}
                            autoComplete="tel"
                            disabled={isLoading}
                          />
                        </FormField>
                      </div>

                      <FormField
                        id="email-display"
                        label="Email"
                        disabled
                        hint="From your sign-in provider and cannot be changed here."
                      >
                        <Input
                          name="email-display"
                          type="email"
                          value={userInfo?.email || ""}
                          disabled
                          className="bg-muted"
                        />
                      </FormField>
                    </fieldset>

                    <OptionalFormSection
                      title="Location details"
                      description="PIN required · city & state auto-fill for India"
                      open={locationOpen}
                      onOpenChange={setLocationOpen}
                    >
                      <LocationFields
                        values={{
                          country: (formData.country as string) || DEFAULT_COUNTRY,
                          state: formData.state as string,
                          city: formData.city as string,
                        }}
                        pinCode={formData.pinCode as string}
                        pinCodeRequired
                        onPinCodeLookup={applyPinLookup}
                        onPinLookupError={handlePinLookupError}
                        onChange={(field, value) =>
                          setValue(
                            field as keyof ProfileFormData,
                            value
                          )
                        }
                        onBlur={(field) =>
                          handleBlur(field as keyof ProfileFormData)
                        }
                        errors={{
                          country: errors.country,
                          state: errors.state,
                          city: errors.city,
                          pinCode: errors.pinCode,
                        }}
                        touched={{
                          country: touched.country,
                          state: touched.state,
                          city: touched.city,
                          pinCode: touched.pinCode,
                        }}
                        disabled={isLoading}
                      />
                    </OptionalFormSection>

                    <OptionalFormSection
                      title="Professional details (optional)"
                      description="Job title, department, and bio"
                      open={professionalOpen}
                      onOpenChange={setProfessionalOpen}
                    >
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <FormField
                            id="jobTitle"
                            label="Job title"
                            error={errors.jobTitle}
                            touched={touched.jobTitle}
                            disabled={isLoading}
                          >
                            <Input
                              name="jobTitle"
                              type="text"
                              placeholder="e.g. Software Engineer"
                              value={formData.jobTitle as string}
                              onChange={handleChange}
                              onBlur={handleFieldBlur("jobTitle")}
                              autoComplete="organization-title"
                              disabled={isLoading}
                            />
                          </FormField>

                          <FormField
                            id="department"
                            label="Department"
                            error={errors.department}
                            touched={touched.department}
                            disabled={isLoading}
                          >
                            <Input
                              name="department"
                              type="text"
                              placeholder="e.g. Engineering"
                              value={formData.department as string}
                              onChange={handleChange}
                              onBlur={handleFieldBlur("department")}
                              disabled={isLoading}
                            />
                          </FormField>
                        </div>

                        <FormField
                          id="bio"
                          label="Bio"
                          error={errors.bio}
                          touched={touched.bio}
                          disabled={isLoading}
                        >
                          <Textarea
                            name="bio"
                            placeholder="Tell us a bit about yourself..."
                            value={formData.bio as string}
                            onChange={handleChange}
                            onBlur={handleFieldBlur("bio")}
                            disabled={isLoading}
                            rows={3}
                          />
                        </FormField>
                      </div>
                    </OptionalFormSection>
                  </div>
                </StickyFormLayout>
              </form>
            </CardContent>
          </>
        )}

        {step === "complete" && (
          <>
            <div className="shrink-0 px-6 pt-6">
              <OnboardingStepIndicator currentStep={3} variant="success" />
            </div>
            <CardHeader className="text-center pb-2">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-500/10 ring-2 ring-green-500/20">
                <CheckCircle2 className="h-8 w-8 text-green-600 dark:text-green-400" aria-hidden />
              </div>
              <CardTitle className="text-2xl font-semibold tracking-tight">
                You&apos;re all set!
              </CardTitle>
              <CardDescription className="text-base">
                {formattedWelcomeName
                  ? `${formattedWelcomeName}, your workspace is ready.`
                  : "Your workspace is ready."}{" "}
                Create your first board or explore reports from the dashboard.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button onClick={goToDashboard} className="w-full">
                Go to dashboard
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                You can finish your profile anytime under Settings → Profile.
              </p>
            </CardContent>
          </>
        )}
      </Card>
    </AuthLayout>
    </>
  );
}
