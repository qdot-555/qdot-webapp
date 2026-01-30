"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { PasswordInput } from "@/components/ui/password-input";
import { Loader2 } from "lucide-react";
import {
  useCreateCredential,
  useUpdateCredential,
  type CredentialEntry,
  type CustomColumn,
  type CreateCredentialInput,
  type UpdateCredentialInput,
} from "@/lib/hooks/useCredentials";
import { cn } from "@/lib/utils";

// Phone validation regex (must match backend)
const phoneNumberRegex = /^[+]?[\d\s\-()]+$/;

interface CredentialFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  credential: CredentialEntry | null;
  customColumns: CustomColumn[];
}

export function CredentialFormDialog({ open, onOpenChange, orgId, credential, customColumns }: CredentialFormDialogProps) {
  const isEditing = !!credential;
  const createCredential = useCreateCredential();
  const updateCredential = useUpdateCredential(credential?.id || "", orgId);

  const [formData, setFormData] = useState({
    companyName: "",
    userIdValue: "",
    password: "",
    applicationRefNo: "",
    fssLicenseNo: "",
    phoneNumber: "",
    mailId: "",
    notes: "",
    customValues: {} as Record<string, string>,
  });
  const [changePassword, setChangePassword] = useState(false);
  const [errors, setErrors] = useState<{ phoneNumber?: string }>({});
  const [touched, setTouched] = useState<{ phoneNumber?: boolean }>({});

  // Validation functions
  const validatePhoneNumber = (value: string): string | undefined => {
    if (value && !phoneNumberRegex.test(value)) {
      return "Invalid phone number. Use only digits, spaces, hyphens, parentheses, and optional + prefix.";
    }
    return undefined;
  };

  useEffect(() => {
    if (open) {
      // Reset validation state when dialog opens
      setErrors({});
      setTouched({});

      if (credential) {
        setFormData({
          companyName: credential.companyName || "",
          userIdValue: credential.userIdValue || "",
          password: "",
          applicationRefNo: credential.applicationRefNo || "",
          fssLicenseNo: credential.fssLicenseNo || "",
          phoneNumber: credential.phoneNumber || "",
          mailId: credential.mailId || "",
          notes: credential.notes || "",
          customValues: Object.fromEntries(
            Object.entries(credential.customValues || {}).map(([k, v]) => [k, v ?? ""])
          ),
        });
        setChangePassword(false);
      } else {
        setFormData({
          companyName: "",
          userIdValue: "",
          password: "",
          applicationRefNo: "",
          fssLicenseNo: "",
          phoneNumber: "",
          mailId: "",
          notes: "",
          customValues: {},
        });
        setChangePassword(false);
      }
    }
  }, [open, credential]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validate before submit
    const phoneError = validatePhoneNumber(formData.phoneNumber);
    if (phoneError) {
      setErrors({ phoneNumber: phoneError });
      setTouched({ phoneNumber: true });
      return;
    }

    try {
      if (isEditing) {
        const updateData: UpdateCredentialInput = {
          companyName: formData.companyName,
          userIdValue: formData.userIdValue || null,
          applicationRefNo: formData.applicationRefNo || null,
          fssLicenseNo: formData.fssLicenseNo || null,
          phoneNumber: formData.phoneNumber || null,
          mailId: formData.mailId || null,
          notes: formData.notes || null,
          customValues: formData.customValues,
        };
        if (changePassword) {
          updateData.password = formData.password || null;
        }
        await updateCredential.mutateAsync(updateData);
      } else {
        const createData: CreateCredentialInput = {
          orgId,
          companyName: formData.companyName,
          userIdValue: formData.userIdValue || null,
          password: formData.password || null,
          applicationRefNo: formData.applicationRefNo || null,
          fssLicenseNo: formData.fssLicenseNo || null,
          phoneNumber: formData.phoneNumber || null,
          mailId: formData.mailId || null,
          notes: formData.notes || null,
          customValues: formData.customValues,
        };
        await createCredential.mutateAsync(createData);
      }
      onOpenChange(false);
    } catch {
      // Error handled by mutation
    }
  };

  const isLoading = createCredential.isPending || updateCredential.isPending;
  const hasValidationErrors = !!errors.phoneNumber;

  const updateField = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));

    // Clear error when user starts typing (real-time feedback)
    if (field === "phoneNumber") {
      const error = validatePhoneNumber(value);
      setErrors((prev) => ({ ...prev, phoneNumber: error }));
    }
  };

  const handlePhoneBlur = () => {
    setTouched((prev) => ({ ...prev, phoneNumber: true }));
    const error = validatePhoneNumber(formData.phoneNumber);
    setErrors((prev) => ({ ...prev, phoneNumber: error }));
  };

  const updateCustomValue = (columnId: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      customValues: { ...prev.customValues, [columnId]: value },
    }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit Credential" : "Add New Credential"}</DialogTitle>
          <DialogDescription>
            {isEditing ? "Update the credential information below." : "Enter the credential details below. All sensitive data is encrypted."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {/* Company Name - Required */}
            <div className="space-y-2">
              <Label htmlFor="companyName">Company Name *</Label>
              <Input id="companyName" value={formData.companyName} onChange={(e) => updateField("companyName", e.target.value)} placeholder="Enter company name" required />
            </div>
            {/* User ID */}
            <div className="space-y-2">
              <Label htmlFor="userIdValue">User ID / Username</Label>
              <Input id="userIdValue" value={formData.userIdValue} onChange={(e) => updateField("userIdValue", e.target.value)} placeholder="Login username" />
            </div>
            {/* Password */}
            <div className="space-y-2 sm:col-span-2">
              {isEditing && credential?.hasPassword ? (
                <>
                  <div className="flex items-center gap-2">
                    <Checkbox id="changePassword" checked={changePassword} onCheckedChange={(c) => setChangePassword(c === true)} />
                    <Label htmlFor="changePassword" className="cursor-pointer">Change password</Label>
                  </div>
                  {changePassword && <PasswordInput id="password" value={formData.password} onChange={(e) => updateField("password", e.target.value)} placeholder="Enter new password" />}
                </>
              ) : (
                <>
                  <Label htmlFor="password">Password</Label>
                  <PasswordInput id="password" value={formData.password} onChange={(e) => updateField("password", e.target.value)} placeholder="Enter password (encrypted)" />
                </>
              )}
            </div>
            {/* Application Ref No */}
            <div className="space-y-2">
              <Label htmlFor="applicationRefNo">Application Ref No</Label>
              <Input id="applicationRefNo" value={formData.applicationRefNo} onChange={(e) => updateField("applicationRefNo", e.target.value)} placeholder="Reference number" />
            </div>
            {/* FSS License No */}
            <div className="space-y-2">
              <Label htmlFor="fssLicenseNo">FSS License No</Label>
              <Input id="fssLicenseNo" value={formData.fssLicenseNo} onChange={(e) => updateField("fssLicenseNo", e.target.value)} placeholder="FSS license number" />
            </div>
            {/* Phone Number */}
            <div className="space-y-2">
              <Label htmlFor="phoneNumber" className={touched.phoneNumber && errors.phoneNumber ? "text-destructive" : ""}>
                Phone Number
              </Label>
              <Input
                id="phoneNumber"
                type="tel"
                value={formData.phoneNumber}
                onChange={(e) => updateField("phoneNumber", e.target.value)}
                onBlur={handlePhoneBlur}
                placeholder="+91 XXXXX XXXXX"
                className={cn(touched.phoneNumber && errors.phoneNumber && "border-destructive focus-visible:ring-destructive")}
              />
              {touched.phoneNumber && errors.phoneNumber && (
                <p className="text-sm text-destructive">{errors.phoneNumber}</p>
              )}
            </div>
            {/* Email */}
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="mailId">Email ID</Label>
              <Input id="mailId" type="email" value={formData.mailId} onChange={(e) => updateField("mailId", e.target.value)} placeholder="contact@example.com" />
            </div>
            {/* Notes */}
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="notes">Notes</Label>
              <Textarea id="notes" value={formData.notes} onChange={(e) => updateField("notes", e.target.value)} placeholder="Additional notes..." rows={2} />
            </div>

            {/* Custom Columns */}
            {customColumns.length > 0 && (
              <>
                <div className="sm:col-span-2">
                  <div className="mb-3 mt-2 border-t pt-3">
                    <Label className="text-sm font-medium text-muted-foreground">Custom Fields</Label>
                  </div>
                </div>
                {customColumns.map((col) => (
                  <div key={col.id} className="space-y-2">
                    <Label htmlFor={`custom_${col.id}`}>
                      {col.columnName} {col.isRequired && "*"}
                    </Label>
                    {col.columnType === "password" ? (
                      <PasswordInput
                        id={`custom_${col.id}`}
                        value={formData.customValues[col.id] || ""}
                        onChange={(e) => updateCustomValue(col.id, e.target.value)}
                        required={col.isRequired}
                      />
                    ) : col.columnType === "date" ? (
                      <Input
                        id={`custom_${col.id}`}
                        type="date"
                        value={formData.customValues[col.id] || ""}
                        onChange={(e) => updateCustomValue(col.id, e.target.value)}
                        required={col.isRequired}
                      />
                    ) : col.columnType === "number" ? (
                      <Input
                        id={`custom_${col.id}`}
                        type="number"
                        value={formData.customValues[col.id] || ""}
                        onChange={(e) => updateCustomValue(col.id, e.target.value)}
                        required={col.isRequired}
                      />
                    ) : col.columnType === "email" ? (
                      <Input
                        id={`custom_${col.id}`}
                        type="email"
                        value={formData.customValues[col.id] || ""}
                        onChange={(e) => updateCustomValue(col.id, e.target.value)}
                        required={col.isRequired}
                      />
                    ) : col.columnType === "url" ? (
                      <Input
                        id={`custom_${col.id}`}
                        type="url"
                        value={formData.customValues[col.id] || ""}
                        onChange={(e) => updateCustomValue(col.id, e.target.value)}
                        placeholder="https://..."
                        required={col.isRequired}
                      />
                    ) : (
                      <Input
                        id={`custom_${col.id}`}
                        value={formData.customValues[col.id] || ""}
                        onChange={(e) => updateCustomValue(col.id, e.target.value)}
                        required={col.isRequired}
                      />
                    )}
                  </div>
                ))}
              </>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading || !formData.companyName.trim() || hasValidationErrors}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isEditing ? "Save Changes" : "Create Credential"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
