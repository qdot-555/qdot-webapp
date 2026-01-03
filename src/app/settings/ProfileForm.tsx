"use client";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StickyFormLayout, FormActions } from "@/components/ui/sticky-form-layout";
import { toast } from "sonner";
import { Loader2, User, Camera, Eye, EyeOff } from "lucide-react";
import {
  profileSchema,
  profileFormDefaults,
  getInitials,
  accountTypeOptions,
  accountHolderTypeOptions,
  type ProfileFormValues,
  type ProfileData,
} from "@/lib/validations";

export default function ProfileForm() {
  const [email, setEmail] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [avatarPreview, setAvatarPreview] = useState<string>("");
  const [showAccountNumber, setShowAccountNumber] = useState<boolean>(false);
  const [showConfirmAccountNumber, setShowConfirmAccountNumber] = useState<boolean>(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: profileFormDefaults,
  });

  const watchedAvatarUrl = watch("avatarUrl");
  const watchedName = watch("displayName");
  const watchedJobTitle = watch("jobTitle");
  const watchedDepartment = watch("department");
  const consentGiven = watch("consentGiven");

  useEffect(() => {
    if (watchedAvatarUrl && /^https?:\/\/.+/.test(watchedAvatarUrl)) {
      setAvatarPreview(watchedAvatarUrl);
    } else {
      setAvatarPreview("");
    }
  }, [watchedAvatarUrl]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch("/api/profile", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok || !data.ok)
          throw new Error(data.error || "Failed to load profile");
        const profile: ProfileData = data.profile;
        if (mounted) {
          setEmail(profile.email);
          setAvatarPreview(profile.avatarUrl || "");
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
            consentGiven: (profile.consentGiven === "true" ? "true" : "false") as "true" | "false",
            bio: profile.bio || "",
            avatarUrl: profile.avatarUrl || "",
            // Bank Details
            bankAccountNumber: profile.bankAccountNumber || "",
            confirmBankAccountNumber: profile.bankAccountNumber || "",
            ifscCode: profile.ifscCode || "",
            accountType: profile.accountType || null,
            accountHolderType: profile.accountHolderType || null,
          });
        }
      } catch (e) {
        toast.error(String(e));
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [reset]);

  const onSubmit = async (values: ProfileFormValues) => {
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok || !data.ok)
        throw new Error(data.error || "Failed to update profile");
      toast.success("Profile updated successfully");
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleCancel = () => {
    // Reset form to initial values by re-fetching
    setLoading(true);
    (async () => {
      try {
        const res = await fetch("/api/profile", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok || !data.ok)
          throw new Error(data.error || "Failed to load profile");
        const profile: ProfileData = data.profile;
        setEmail(profile.email);
        setAvatarPreview(profile.avatarUrl || "");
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
          consentGiven: (profile.consentGiven === "true" ? "true" : "false") as "true" | "false",
          bio: profile.bio || "",
          avatarUrl: profile.avatarUrl || "",
          // Bank Details
          bankAccountNumber: profile.bankAccountNumber || "",
          confirmBankAccountNumber: profile.bankAccountNumber || "",
          ifscCode: profile.ifscCode || "",
          accountType: profile.accountType || null,
          accountHolderType: profile.accountHolderType || null,
        });
      } catch (e) {
        toast.error(String(e));
      } finally {
        setLoading(false);
      }
    })();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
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
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <svg
                      className="mr-2 h-4 w-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M5 13l4 4L19 7"
                      />
                    </svg>
                    Save Changes
                  </>
                )}
              </Button>
            }
          />
        }
      >
        <div className="space-y-6">
          {/* Profile Header */}
      <div className="flex items-start gap-4 pb-4 border-b">
        <div className="relative">
          <Avatar className="h-16 w-16">
            {avatarPreview ? (
              <AvatarImage src={avatarPreview} alt="Avatar" />
            ) : null}
            <AvatarFallback className="text-lg">
              {watchedName ? (
                getInitials(watchedName)
              ) : (
                <User className="h-6 w-6" />
              )}
            </AvatarFallback>
          </Avatar>
          <button
            type="button"
            className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-sm hover:bg-primary/90 transition-colors"
            title="Change avatar"
          >
            <Camera className="h-3 w-3" />
          </button>
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-lg truncate">
            {watchedName || "Name"}
          </h3>
          <p className="text-sm text-muted-foreground truncate">
            {watchedJobTitle || "Designation"}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            <span className="font-medium">Employee ID:</span>{" "}
            <span className="ml-2 font-medium">Department:</span>{" "}
            {watchedDepartment || "-"}
          </p>
        </div>
      </div>

      {/* Tabbed Interface */}
      <Tabs defaultValue="about" className="w-full">
        <TabsList className="w-full justify-start border-b rounded-none h-auto p-0 bg-transparent">
          <TabsTrigger
            value="about"
            className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 pb-2"
          >
            About
          </TabsTrigger>
          <TabsTrigger
            value="bank"
            className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 pb-2"
          >
            Bank Details
          </TabsTrigger>
          <TabsTrigger
            value="other"
            className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 pb-2"
          >
            Other Details
          </TabsTrigger>
          <TabsTrigger
            value="payroll"
            className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none px-4 pb-2"
          >
            Payroll Details
          </TabsTrigger>
        </TabsList>

        {/* About Tab */}
        <TabsContent value="about" className="pt-6 space-y-4">
          {/* Mobile Number & Email ID */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label htmlFor="phoneNumber" className="text-primary text-xs">
                Mobile Number:
              </Label>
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
            <div className="space-y-1">
              <Label htmlFor="email" className="text-primary text-xs">
                Email ID:
              </Label>
              <Input
                id="email"
                type="email"
                value={email}
                readOnly
                disabled
                className="bg-muted"
                placeholder="xyz@gmail.com"
              />
            </div>
          </div>

          {/* Address */}
          <div className="space-y-1">
            <Label htmlFor="address" className="text-primary text-xs">
              Address:
            </Label>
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

          {/* City & State */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label htmlFor="city" className="text-primary text-xs">
                City:
              </Label>
              <Input
                id="city"
                placeholder="Enter city"
                {...register("city")}
                disabled={isSubmitting}
              />
              {errors.city && (
                <p className="text-xs text-destructive">{errors.city.message}</p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="state" className="text-primary text-xs">
                State:
              </Label>
              <Input
                id="state"
                placeholder="Enter state"
                {...register("state")}
                disabled={isSubmitting}
              />
              {errors.state && (
                <p className="text-xs text-destructive">
                  {errors.state.message}
                </p>
              )}
            </div>
          </div>

          {/* Country & Pin Code */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label htmlFor="country" className="text-primary text-xs">
                Country:
              </Label>
              <Input
                id="country"
                placeholder="Enter country"
                {...register("country")}
                disabled={isSubmitting}
              />
              {errors.country && (
                <p className="text-xs text-destructive">
                  {errors.country.message}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="pinCode" className="text-primary text-xs">
                Pin Code:
              </Label>
              <Input
                id="pinCode"
                placeholder="Enter pin code"
                {...register("pinCode")}
                disabled={isSubmitting}
              />
              {errors.pinCode && (
                <p className="text-xs text-destructive">
                  {errors.pinCode.message}
                </p>
              )}
            </div>
          </div>

          {/* PAN */}
          <div className="space-y-1">
            <Label htmlFor="pan" className="text-primary text-xs">
              PAN: <span className="text-destructive">*</span>
            </Label>
            <Input
              id="pan"
              placeholder="Enter PAN number"
              {...register("pan")}
              disabled={isSubmitting}
              className="uppercase"
              maxLength={10}
            />
            {errors.pan && (
              <p className="text-xs text-destructive">{errors.pan.message}</p>
            )}
          </div>

          {/* Consent Checkbox */}
          <div className="border rounded-lg p-4 bg-blue-50 dark:bg-blue-950/20 flex items-start gap-3 mt-4">
            <input
              type="checkbox"
              id="consent"
              checked={consentGiven === "true"}
              onChange={(e) =>
                setValue("consentGiven", e.target.checked ? "true" : "false")
              }
              className="mt-1 h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
              disabled={isSubmitting}
            />
            <label
              htmlFor="consent"
              className="text-sm text-muted-foreground leading-relaxed"
            >
              I solemnly agree that I&apos;m ready to give my data and agree to
              vendor portal also agreeing for tech, civil and statutory
              compliances.
            </label>
          </div>
        </TabsContent>

        {/* Bank Details Tab */}
        <TabsContent value="bank" className="pt-6 space-y-4">
          {/* Bank Account Number & Confirm */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label htmlFor="bankAccountNumber" className="text-primary text-xs">
                Bank Account Number: <span className="text-destructive">*</span>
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
                  onClick={() => setShowAccountNumber(!showAccountNumber)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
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
            <div className="space-y-1">
              <Label htmlFor="confirmBankAccountNumber" className="text-primary text-xs">
                Confirm Bank Account Number: <span className="text-destructive">*</span>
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
                  onClick={() => setShowConfirmAccountNumber(!showConfirmAccountNumber)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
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

          {/* Account Type & Account Holder Type */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label htmlFor="accountType" className="text-primary text-xs">
                Account Type: <span className="text-destructive">*</span>
              </Label>
              <Select
                value={watch("accountType") || ""}
                onValueChange={(value) => setValue("accountType", value as "savings" | "current" | "salary")}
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
            <div className="space-y-1">
              <Label className="text-primary text-xs">
                Account Holder Type: <span className="text-destructive">*</span>
              </Label>
              <div className="flex items-center gap-6 h-10">
                {accountHolderTypeOptions.map((type) => (
                  <label key={type} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      value={type}
                      checked={watch("accountHolderType") === type}
                      onChange={() => setValue("accountHolderType", type)}
                      disabled={isSubmitting}
                      className="h-4 w-4 text-primary focus:ring-primary border-gray-300"
                    />
                    <span className="text-sm text-primary">
                      {type.charAt(0).toUpperCase() + type.slice(1)}
                    </span>
                  </label>
                ))}
              </div>
              {errors.accountHolderType && (
                <p className="text-xs text-destructive">
                  {errors.accountHolderType.message}
                </p>
              )}
            </div>
          </div>

          {/* IFSC Code */}
          <div className="space-y-1">
            <Label htmlFor="ifscCode" className="text-primary text-xs">
              IFSC Code: <span className="text-destructive">*</span>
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
              Bank details will be auto-filled after entering IFSC code
            </p>
            {errors.ifscCode && (
              <p className="text-xs text-destructive">{errors.ifscCode.message}</p>
            )}
          </div>
        </TabsContent>

        {/* Other Details Tab */}
        <TabsContent value="other" className="pt-6 space-y-3">
          <p className="text-sm text-muted-foreground mb-4">
            Manage your statutory compliance and tax details
          </p>

          {/* Clickable Cards for statutory details */}
          {[
            { title: "PF (Provident Fund)", description: "Employee Provident Fund details" },
            { title: "ESI (Employee State Insurance)", description: "Health Insurance details" },
            { title: "PT (Professional Tax)", description: "Professional tax details" },
            { title: "GST (Goods and Services Tax)", description: "GST registration details" },
            { title: "IT (Income Tax)", description: "Income tax details" },
            { title: "KYC Documents", description: "KYC Documents" },
          ].map((item) => (
            <Card
              key={item.title}
              className="p-0 py-0 gap-0 cursor-pointer hover:bg-muted/50 transition-colors"
              onClick={() => toast.info(`${item.title} - Under Development`)}
            >
              <div className="flex items-center justify-between p-4">
                <div>
                  <h4 className="font-medium text-primary">{item.title}</h4>
                  <p className="text-sm text-muted-foreground">{item.description}</p>
                </div>
                <svg className="h-5 w-5 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </div>
            </Card>
          ))}

          {/* Note */}
          <div className="border border-yellow-300 bg-yellow-50 dark:bg-yellow-950/20 rounded-lg p-4 mt-6">
            <p className="text-sm text-yellow-800 dark:text-yellow-200">
              <span className="font-medium">Note:</span> These details are used for statutory compliance and payroll processing. Please ensure all information is accurate and up to date.
            </p>
          </div>
        </TabsContent>

        {/* Payroll Details Tab - Placeholder */}
        <TabsContent value="payroll" className="pt-6">
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
              <svg
                className="h-8 w-8 text-muted-foreground"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
                />
              </svg>
            </div>
            <h3 className="font-medium text-lg mb-2">Payroll Details</h3>
            <p className="text-sm text-muted-foreground max-w-sm">
              Payroll information management is coming soon. You&apos;ll be able
              to view and manage your payroll details here.
            </p>
          </div>
        </TabsContent>
      </Tabs>
        </div>
      </StickyFormLayout>
    </form>
  );
}

