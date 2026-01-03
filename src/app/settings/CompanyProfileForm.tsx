"use client";
import { useEffect, useState } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { StickyFormLayout, FormActions } from "@/components/ui/sticky-form-layout";
import { toast } from "sonner";
import { Loader2, Building2, Plus, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import {
  companyProfileSchema,
  companyProfileFormDefaults,
  getInitials,
  type CompanyProfileFormValues,
  type CompanyProfileData,
} from "@/lib/validations";

export default function CompanyProfileForm() {
  const [loading, setLoading] = useState<boolean>(true);
  const [logoPreview, setLogoPreview] = useState<string>("");

  const { register, handleSubmit, reset, watch, control, formState: { errors, isSubmitting } } = useForm<CompanyProfileFormValues>({
    resolver: zodResolver(companyProfileSchema),
    defaultValues: companyProfileFormDefaults,
  });

  const { fields: subsidiaryFields, append: appendSubsidiary, remove: removeSubsidiary } = useFieldArray({
    control, name: "subsidiaryInfo",
  });

  const { fields: branchFields, append: appendBranch, remove: removeBranch } = useFieldArray({
    control, name: "branchInfo",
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
            branchInfo: profile.branchInfo || [],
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

  if (loading) {
    return <div className="flex items-center justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  return (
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

      {/* Branch Information */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <Label>Branch Offices</Label>
          <Button type="button" variant="outline" size="sm" onClick={() => appendBranch({ name: "", address: "", phone: "", email: "" })}>
            <Plus className="h-4 w-4 mr-1" /> Add Branch
          </Button>
        </div>
        {branchFields.length === 0 && <p className="text-sm text-muted-foreground">No branch offices added.</p>}
        {branchFields.map((field, index) => (
          <Card key={field.id} className="mb-2">
            <CardContent className="pt-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-2">
                <Input placeholder="Branch name" {...register(`branchInfo.${index}.name`)} />
                <Input placeholder="Phone" {...register(`branchInfo.${index}.phone`)} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <Input placeholder="Email" {...register(`branchInfo.${index}.email`)} />
                <div className="flex gap-2">
                  <Input placeholder="Address" {...register(`branchInfo.${index}.address`)} className="flex-1" />
                  <Button type="button" variant="ghost" size="icon" onClick={() => removeBranch(index)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
        </div>
      </StickyFormLayout>
    </form>
  );
}

