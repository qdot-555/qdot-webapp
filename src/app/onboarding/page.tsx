"use client";
import { useEffect, useState, useCallback, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { toast } from "sonner";
import { CheckCircle2, ArrowRight, User, Building2, Rocket, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { StickyFormLayout, FormActions } from "@/components/ui/sticky-form-layout";
import { createSupabaseBrowser } from "@/lib/supabase/client";
import { useFormValidation, type FieldConfig } from "@/lib/hooks/useFormValidation";
import {
  validateName,
  validatePhone,
  validatePinCode,
  validateOptionalText,
} from "@/lib/validations/form-validation";

type Step = "loading" | "welcome" | "profile" | "complete";

interface UserInfo {
  email: string;
  displayName: string;
  avatarUrl?: string;
}

interface ProfileFormData extends Record<string, unknown> {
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

// Form validators configuration - matches standard signup form
const formValidators: Partial<Record<keyof ProfileFormData, FieldConfig>> = {
  displayName: { validator: (v) => validateName(v as string, "Name") },
  phoneNumber: { validator: (v) => validatePhone(v as string) },
  pinCode: { validator: (v) => validatePinCode(v as string) },
  city: { validator: (v) => validateOptionalText(v as string, "City") },
  state: { validator: (v) => validateOptionalText(v as string, "State") },
  country: { validator: (v) => validateOptionalText(v as string, "Country") },
  jobTitle: { validator: (v) => validateOptionalText(v as string, "Job Title") },
  department: { validator: (v) => validateOptionalText(v as string, "Department") },
  bio: { validator: (v) => validateOptionalText(v as string, "Bio", 500) },
};

// Initial form data for the profile form
const initialFormData: ProfileFormData = {
  displayName: "",
  phoneNumber: "",
  pinCode: "",
  city: "",
  state: "",
  country: "",
  jobTitle: "",
  department: "",
  bio: "",
};

export default function OnboardingPage() {
  const [step, setStep] = useState<Step>("loading");
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  // Form validation hook - matches standard signup form pattern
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

  // Handle input change
  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const { name, value } = e.target;
      setValue(name as keyof ProfileFormData, value);
    },
    [setValue]
  );

  // Handle field blur for validation
  const handleFieldBlur = useCallback(
    (fieldName: keyof ProfileFormData) => () => {
      handleBlur(fieldName);
    },
    [handleBlur]
  );

  // Focus first error field after validation
  const focusFirstError = useCallback(() => {
    if (firstErrorField) {
      const element = document.getElementById(firstErrorField as string);
      element?.focus();
    }
  }, [firstErrorField]);

  // Fetch user info on mount
  useEffect(() => {
    async function fetchUserInfo() {
      try {
        const supabase = createSupabaseBrowser();
        const { data: { user } } = await supabase.auth.getUser();

        if (user?.email) {
          const metadata = user.user_metadata || {};
          // Get display name from various possible sources
          const displayName =
            metadata.display_name ||
            metadata.full_name ||
            metadata.name ||
            user.email.split("@")[0];

          setUserInfo({
            email: user.email,
            displayName: displayName,
            avatarUrl: metadata.avatar_url || metadata.picture,
          });

          // Pre-fill the form with all available user info from metadata
          // These fields are stored during signup in user_metadata
          setValues((prev) => ({
            ...prev,
            displayName: displayName,
            phoneNumber: metadata.phone_number || prev.phoneNumber,
            pinCode: metadata.pin_code || prev.pinCode,
            city: metadata.city || prev.city,
            state: metadata.state || prev.state,
            country: metadata.country || prev.country,
          }));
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

    // Validate required fields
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

  // Loading state while fetching user info
  if (step === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 p-4">
        <Card className="w-full max-w-lg">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
            <p className="text-muted-foreground">Setting up your account...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 p-4">
      <Card className="w-full max-w-lg">
        {/* Step: Welcome */}
        {step === "welcome" && (
          <>
            <CardHeader className="text-center">
              {userInfo?.avatarUrl ? (
                <Image
                  src={userInfo.avatarUrl}
                  alt="Profile"
                  width={64}
                  height={64}
                  className="mx-auto mb-4 h-16 w-16 rounded-full object-cover"
                />
              ) : (
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                  <Rocket className="h-8 w-8 text-primary" />
                </div>
              )}
              <CardTitle className="text-2xl">
                Welcome{userInfo?.displayName ? `, ${userInfo.displayName}` : " to TaskPilot"}!
              </CardTitle>
              <CardDescription>
                Your account has been created successfully. Let&apos;s get you set up for success.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 text-green-500 mt-0.5" />
                  <div>
                    <p className="font-medium">Account Created</p>
                    <p className="text-sm text-muted-foreground">
                      {userInfo?.email ? `Signed in as ${userInfo.email}` : "Your account is ready to use"}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <User className="h-5 w-5 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="font-medium">Complete Your Profile</p>
                    <p className="text-sm text-muted-foreground">Add job title and department info</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Building2 className="h-5 w-5 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="font-medium">Join or Create a Team</p>
                    <p className="text-sm text-muted-foreground">Collaborate with your colleagues</p>
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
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

        {/* Step: Profile - matches standard signup form layout and styling */}
        {step === "profile" && (
          <>
            <CardHeader>
              <CardTitle>Complete Your Profile</CardTitle>
              <CardDescription>
                Fill in your details to complete your registration for {process.env.NEXT_PUBLIC_APP_NAME || "TaskPilot"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleProfileSubmit}
                aria-label="Complete profile form"
                noValidate
              >
                <StickyFormLayout
                  maxHeight="calc(100vh - 350px)"
                  actions={
                    <div className="flex gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleSkip}
                        disabled={isLoading}
                        className="flex-1"
                      >
                        Skip for now
                      </Button>
                      <Button type="submit" disabled={isLoading} className="flex-1">
                        {isLoading ? (
                          <span className="flex items-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Saving...
                          </span>
                        ) : (
                          <>
                            Complete Profile
                            <ArrowRight className="ml-2 h-4 w-4" />
                          </>
                        )}
                      </Button>
                    </div>
                  }
                >
                  <div className="space-y-4">
                    {/* Live region for form-level announcements */}
                    <div aria-live="assertive" aria-atomic="true" className="sr-only">
                      {Object.values(errors).filter(Boolean).length > 0 &&
                        `Form has ${Object.values(errors).filter(Boolean).length} errors`}
                    </div>

                    {/* Account Information Section - matches standard signup form */}
                <fieldset className="space-y-4">
                  <legend className="text-sm font-medium text-muted-foreground mb-2">
                    Account Information
                  </legend>

                  {/* Row 1: Name and Phone */}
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
                      label="Phone Number"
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
                        placeholder="+91 98765 43210"
                        value={formData.phoneNumber as string}
                        onChange={handleChange}
                        onBlur={handleFieldBlur("phoneNumber")}
                        autoComplete="tel"
                        disabled={isLoading}
                      />
                    </FormField>
                  </div>

                  {/* Row 2: Pin Code (Email is pre-filled from OAuth) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      id="email-display"
                      label="Email"
                      disabled
                    >
                      <Input
                        name="email-display"
                        type="email"
                        value={userInfo?.email || ""}
                        disabled
                        className="bg-muted"
                      />
                    </FormField>

                    <FormField
                      id="pinCode"
                      label="Pin Code"
                      required
                      error={errors.pinCode}
                      touched={touched.pinCode}
                      showSuccess
                      disabled={isLoading}
                    >
                      <Input
                        name="pinCode"
                        type="text"
                        inputMode="numeric"
                        placeholder="123456"
                        value={formData.pinCode as string}
                        onChange={handleChange}
                        onBlur={handleFieldBlur("pinCode")}
                        autoComplete="postal-code"
                        disabled={isLoading}
                      />
                    </FormField>
                  </div>
                </fieldset>

                {/* Location Details Section (Optional) - matches standard signup form */}
                <fieldset className="space-y-4">
                  <legend className="text-sm font-medium text-muted-foreground mb-2">
                    Location Details <span className="text-xs font-normal">(Optional)</span>
                  </legend>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <FormField
                      id="city"
                      label="City"
                      error={errors.city}
                      touched={touched.city}
                      disabled={isLoading}
                    >
                      <Input
                        name="city"
                        type="text"
                        placeholder="Mumbai"
                        value={formData.city as string}
                        onChange={handleChange}
                        onBlur={handleFieldBlur("city")}
                        autoComplete="address-level2"
                        disabled={isLoading}
                      />
                    </FormField>

                    <FormField
                      id="state"
                      label="State"
                      error={errors.state}
                      touched={touched.state}
                      disabled={isLoading}
                    >
                      <Input
                        name="state"
                        type="text"
                        placeholder="Maharashtra"
                        value={formData.state as string}
                        onChange={handleChange}
                        onBlur={handleFieldBlur("state")}
                        autoComplete="address-level1"
                        disabled={isLoading}
                      />
                    </FormField>

                    <FormField
                      id="country"
                      label="Country"
                      error={errors.country}
                      touched={touched.country}
                      disabled={isLoading}
                    >
                      <Input
                        name="country"
                        type="text"
                        placeholder="India"
                        value={formData.country as string}
                        onChange={handleChange}
                        onBlur={handleFieldBlur("country")}
                        autoComplete="country-name"
                        disabled={isLoading}
                      />
                    </FormField>
                  </div>
                </fieldset>

                {/* Professional Details Section (Optional) */}
                <fieldset className="space-y-4">
                  <legend className="text-sm font-medium text-muted-foreground mb-2">
                    Professional Details <span className="text-xs font-normal">(Optional)</span>
                  </legend>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      id="jobTitle"
                      label="Job Title"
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
                </fieldset>
                  </div>
                </StickyFormLayout>
              </form>
            </CardContent>
          </>
        )}

        {/* Step: Complete */}
        {step === "complete" && (
          <>
            <CardHeader className="text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
                <CheckCircle2 className="h-8 w-8 text-green-600" />
              </div>
              <CardTitle className="text-2xl">You&apos;re All Set!</CardTitle>
              <CardDescription>
                Your account is ready. Start managing your tasks and projects.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button onClick={goToDashboard} className="w-full">
                Go to Dashboard
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardContent>
          </>
        )}
      </Card>
    </div>
  );
}
