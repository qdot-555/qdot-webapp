"use client";
import { useEffect, useState } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSearchParams, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { StickyFormLayout, FormActions } from "@/components/ui/sticky-form-layout";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { toast } from "sonner";
import { Loader2, Building2, Plus, Trash2, Edit, MapPin, CheckCircle2, ArrowRight, ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import {
  companyProfileSchema,
  companyProfileFormDefaults,
  getInitials,
  type CompanyProfileFormValues,
  type CompanyProfileData,
} from "@/lib/validations";
import { useWorkspaces, useOrganization } from "@/lib/hooks/useWorkspaces";
import {
  useOfficeBranches,
  useCreateOffice,
  useUpdateOffice,
  useDeleteOffice,
  type Office,
  type OfficeContact,
} from "@/lib/hooks/useOfficeBranches";

// Office editing state
interface OfficeFormData {
  name: string;
  address: string;
  phone: string;
  email: string;
}

// ============================================================================
// Wizard Return Banner
// ============================================================================

function WizardReturnBanner({
  orgId,
  onDismiss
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
                <>
                  Your company profile is complete. Ready to finish the setup?
                </>
              ) : (
                <>
                  Complete your company profile or skip to finish the setup wizard.
                </>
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
  const [loading, setLoading] = useState<boolean>(true);
  const [logoPreview, setLogoPreview] = useState<string>("");
  const [showWizardBanner, setShowWizardBanner] = useState(false);
  const searchParams = useSearchParams();
  const router = useRouter();

  // Office management state
  const [editingOffice, setEditingOffice] = useState<Office | null>(null);
  const [officeFormData, setOfficeFormData] = useState<OfficeFormData>({
    name: "",
    address: "",
    phone: "",
    email: "",
  });

  // Get organization ID from workspace
  const { data: workspaceData } = useWorkspaces();
  const workspaces = workspaceData?.workspaces || [];
  const activeWorkspace = workspaces.find((w) => w.id === workspaceData?.activeWorkspaceId);
  const orgId = activeWorkspace?.orgId || "";

  // Check if coming from wizard
  useEffect(() => {
    const fromWizard = searchParams.get("from") === "wizard";
    if (fromWizard) {
      setShowWizardBanner(true);
    }
  }, [searchParams]);

  // Fetch offices from branches table
  const { data: offices = [], isLoading: officesLoading } = useOfficeBranches(orgId);
  const createOffice = useCreateOffice(orgId);
  const updateOffice = useUpdateOffice(orgId, editingOffice?.id || "");
  const deleteOffice = useDeleteOffice(orgId);

  const { register, handleSubmit, reset, watch, control, formState: { errors, isSubmitting } } = useForm<CompanyProfileFormValues>({
    resolver: zodResolver(companyProfileSchema),
    defaultValues: companyProfileFormDefaults,
  });

  const { fields: subsidiaryFields, append: appendSubsidiary, remove: removeSubsidiary } = useFieldArray({
    control, name: "subsidiaryInfo",
  });

  const watchedLogoUrl = watch("logoUrl");
  const watchedCompanyName = watch("companyName");

  useEffect(() => {
    if (watchedLogoUrl && /^https?:\/\/.+/.test(watchedLogoUrl)) {
      setLogoPreview(watchedLogoUrl);
    } else {
      setLogoPreview("");
    }
  }, [watchedLogoUrl]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch("/api/company-profile", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load company profile");
        const profile: CompanyProfileData = data.companyProfile;
        if (mounted) {
          setLogoPreview(profile.logoUrl || "");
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
        }
      } catch (e) {
        toast.error(String(e));
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [reset]);

  const onSubmit = async (values: CompanyProfileFormValues) => {
    try {
      const res = await fetch("/api/company-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update company profile");
      toast.success("Company profile updated successfully");
    } catch (e) {
      toast.error(String(e));
    }
  };

  // Office management handlers
  const handleAddOffice = () => {
    setEditingOffice(null);
    setOfficeFormData({ name: "", address: "", phone: "", email: "" });
  };

  const handleEditOffice = (office: Office) => {
    setEditingOffice(office);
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
        // Update existing office
        await updateOffice.mutateAsync({
          name: officeFormData.name,
          contact,
        });
        setEditingOffice(null);
      } else {
        // Create new office
        await createOffice.mutateAsync({
          name: officeFormData.name,
          contact,
        });
      }
      setOfficeFormData({ name: "", address: "", phone: "", email: "" });
    } catch (error) {
      // Error handling is done in the mutation hooks
    }
  };

  const handleCancelOfficeEdit = () => {
    setEditingOffice(null);
    setOfficeFormData({ name: "", address: "", phone: "", email: "" });
  };

  const handleDeleteOffice = async (officeId: string) => {
    if (!confirm("Are you sure you want to delete this office? This action cannot be undone.")) {
      return;
    }
    try {
      await deleteOffice.mutateAsync(officeId);
    } catch (error) {
      // Error handling is done in the mutation hook
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div>
      {/* Show wizard return banner if coming from setup wizard */}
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
                <Button type="button" variant="outline" onClick={() => reset()} disabled={isSubmitting}>
                  Cancel
                </Button>
              }
              primaryAction={
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Saving...</> : "Save Changes"}
                </Button>
              }
            />
          }
        >
          <div className="space-y-6">
          {/* Logo and Basic Info */}
      <div className="flex items-start gap-6">
        <Avatar className="h-20 w-20 shrink-0 border">
          {logoPreview ? <AvatarImage src={logoPreview} alt="Company logo" /> : null}
          <AvatarFallback className="text-xl">
            {watchedCompanyName ? getInitials(watchedCompanyName) : <Building2 className="h-8 w-8" />}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 space-y-4">
          <div className="space-y-1">
            <Label htmlFor="logoUrl">Company Logo URL</Label>
            <Input id="logoUrl" placeholder="https://..." {...register("logoUrl")} />
            {errors.logoUrl && <p className="text-xs text-destructive">{errors.logoUrl.message}</p>}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label htmlFor="companyName">Company Name <span className="text-destructive">*</span></Label>
              <Input id="companyName" placeholder="Acme Corporation" {...register("companyName")} />
              {errors.companyName && <p className="text-xs text-destructive">{errors.companyName.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="tradeName">Trade Name</Label>
              <Input id="tradeName" placeholder="Acme" {...register("tradeName")} />
            </div>
          </div>
        </div>
      </div>

      {/* Tagline */}
      <div className="space-y-1">
        <Label htmlFor="tagline">Tagline / Slogan</Label>
        <Input id="tagline" placeholder="Building the future together" {...register("tagline")} />
      </div>

      {/* Registration Numbers */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="gstNumber">GST Number</Label>
          <Input id="gstNumber" placeholder="22AAAAA0000A1Z5" {...register("gstNumber")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="panNumber">PAN Number</Label>
          <Input id="panNumber" placeholder="AAAAA0000A" {...register("panNumber")} />
        </div>
      </div>

      {/* Contact Info */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="companyEmail">Company Email</Label>
          <Input id="companyEmail" type="email" placeholder="info@company.com" {...register("companyEmail")} />
          {errors.companyEmail && <p className="text-xs text-destructive">{errors.companyEmail.message}</p>}
        </div>
        <div className="space-y-1">
          <Label htmlFor="companyPhone">Company Phone</Label>
          <Input id="companyPhone" placeholder="+91 98765 43210" {...register("companyPhone")} />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="businessType">Business Type</Label>
          <Input id="businessType" placeholder="Software Development" {...register("businessType")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="website">Website</Label>
          <Input id="website" placeholder="https://company.com" {...register("website")} />
          {errors.website && <p className="text-xs text-destructive">{errors.website.message}</p>}
        </div>
      </div>

      {/* Addresses */}
      <div className="space-y-1">
        <Label htmlFor="address">Company Address</Label>
        <Textarea id="address" placeholder="123 Main Street, City, State, Country" {...register("address")} rows={2} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="billingAddress">Billing Address</Label>
          <Textarea id="billingAddress" placeholder="Billing address..." {...register("billingAddress")} rows={2} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="shippingAddress">Shipping Address</Label>
          <Textarea id="shippingAddress" placeholder="Shipping address..." {...register("shippingAddress")} rows={2} />
        </div>
      </div>

      {/* Subsidiary Companies */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <Label>Subsidiary Companies</Label>
          <Button type="button" variant="outline" size="sm" onClick={() => appendSubsidiary({ name: "", businessType: "", website: "", isDefault: false })}>
            <Plus className="h-4 w-4 mr-1" /> Add Subsidiary
          </Button>
        </div>
        {subsidiaryFields.length === 0 && <p className="text-sm text-muted-foreground">No subsidiary companies added.</p>}
        {subsidiaryFields.map((field, index) => (
          <Card key={field.id} className="mb-2">
            <CardContent className="pt-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <Input placeholder="Subsidiary name" {...register(`subsidiaryInfo.${index}.name`)} />
                <Input placeholder="Business type" {...register(`subsidiaryInfo.${index}.businessType`)} />
                <div className="flex gap-2">
                  <Input placeholder="Website" {...register(`subsidiaryInfo.${index}.website`)} className="flex-1" />
                  <Button type="button" variant="ghost" size="icon" onClick={() => removeSubsidiary(index)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Branch Offices - Now using branches table */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <Label className="text-base">Branch Offices</Label>
            <p className="text-sm text-muted-foreground mt-1">
              Manage your organization's office locations. These are synced with Organization Structure.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleAddOffice}>
            <Plus className="h-4 w-4 mr-1" /> Add Office
          </Button>
        </div>

        {officesLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : offices.length === 0 && !editingOffice && !officeFormData.name ? (
          <p className="text-sm text-muted-foreground py-4">No branch offices added yet.</p>
        ) : (
          <div className="space-y-2">
            {/* Existing offices */}
            {offices.map((office) => (
              <Card key={office.id} className="mb-2">
                <CardContent className="pt-4">
                  {editingOffice?.id === office.id ? (
                    // Edit mode
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <Input
                          placeholder="Office name *"
                          value={officeFormData.name}
                          onChange={(e) => setOfficeFormData({ ...officeFormData, name: e.target.value })}
                        />
                        <Input
                          placeholder="Phone"
                          value={officeFormData.phone}
                          onChange={(e) => setOfficeFormData({ ...officeFormData, phone: e.target.value })}
                        />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <Input
                          placeholder="Email"
                          type="email"
                          value={officeFormData.email}
                          onChange={(e) => setOfficeFormData({ ...officeFormData, email: e.target.value })}
                        />
                        <Input
                          placeholder="Address"
                          value={officeFormData.address}
                          onChange={(e) => setOfficeFormData({ ...officeFormData, address: e.target.value })}
                        />
                      </div>
                      <div className="flex gap-2 justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleCancelOfficeEdit}
                          disabled={updateOffice.isPending}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleSaveOffice}
                          disabled={updateOffice.isPending}
                        >
                          {updateOffice.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                          Save Changes
                        </Button>
                      </div>
                    </div>
                  ) : (
                    // View mode
                    <div className="flex items-start justify-between">
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <MapPin className="h-4 w-4 text-muted-foreground" />
                          <h4 className="font-medium">{office.name}</h4>
                        </div>
                        <div className="text-sm text-muted-foreground space-y-0.5 ml-6">
                          {office.contact?.address && <p>{office.contact.address}</p>}
                          {office.contact?.phone && <p>Phone: {office.contact.phone}</p>}
                          {office.contact?.email && <p>Email: {office.contact.email}</p>}
                          {office.memberCount > 0 && (
                            <p className="text-xs text-primary mt-1">
                              {office.memberCount} {office.memberCount === 1 ? "member" : "members"} assigned
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleEditOffice(office)}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteOffice(office.id)}
                          disabled={deleteOffice.isPending}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}

            {/* New office form */}
            {!editingOffice && officeFormData.name && (
              <Card className="mb-2 border-primary">
                <CardContent className="pt-4">
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <Input
                        placeholder="Office name *"
                        value={officeFormData.name}
                        onChange={(e) => setOfficeFormData({ ...officeFormData, name: e.target.value })}
                      />
                      <Input
                        placeholder="Phone"
                        value={officeFormData.phone}
                        onChange={(e) => setOfficeFormData({ ...officeFormData, phone: e.target.value })}
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <Input
                        placeholder="Email"
                        type="email"
                        value={officeFormData.email}
                        onChange={(e) => setOfficeFormData({ ...officeFormData, email: e.target.value })}
                      />
                      <Input
                        placeholder="Address"
                        value={officeFormData.address}
                        onChange={(e) => setOfficeFormData({ ...officeFormData, address: e.target.value })}
                      />
                    </div>
                    <div className="flex gap-2 justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleCancelOfficeEdit}
                        disabled={createOffice.isPending}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleSaveOffice}
                        disabled={createOffice.isPending}
                      >
                        {createOffice.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Add Office
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
          </div>
        </StickyFormLayout>
      </form>
    </div>
  );
}

