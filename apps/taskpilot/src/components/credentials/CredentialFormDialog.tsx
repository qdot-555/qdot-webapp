"use client";

import { useMemo, useState } from "react";
import { Building2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { CustomerPicker } from "@/components/customers/CustomerPicker";
import { useCustomers } from "@/lib/hooks/useCustomers";
import { toCustomerLite, sortCustomersByName, type CustomerLite } from "@/lib/customer-lite";
import {
  useCreateCredential,
  useUpdateCredential,
  type CredentialEntry,
  type CustomColumn,
  type CredentialType,
  type CredentialTypeColumn,
  type CreateCredentialInput,
  type UpdateCredentialInput,
} from "@/lib/hooks/useCredentials";
import { cn } from "@/lib/utils";

const phoneNumberRegex = /^[+]?[\d\s\-()]+$/;

interface CredentialFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgId: string;
  credential: CredentialEntry | null;
  credentialTypeId?: string | null;
  typeColumns?: CredentialTypeColumn[];
  customColumns: CustomColumn[];
  /** Lock the credential to a specific customer (e.g. from Customer-first view or board modal). */
  lockedCustomerId?: string | null;
  lockedCustomerName?: string | null;
  /** Pre-select a customer when creating without locking it. */
  defaultCustomerId?: string | null;
  /** Optional customer list override to avoid refetching when parent already has customers. */
  customers?: CustomerLite[];
  /** Allow choosing the credential type (portal) inside the dialog when creating. */
  allowTypeSelection?: boolean;
  types?: CredentialType[];
}

type FormDataState = {
  companyName: string;
  userIdValue: string;
  password: string;
  applicationRefNo: string;
  fssLicenseNo: string;
  phoneNumber: string;
  mailId: string;
  notes: string;
  customValues: Record<string, string>;
};

function applyCustomerDefaults(
  prev: FormDataState,
  customer: CustomerLite | undefined,
  typeSlug?: string | null
): FormDataState {
  if (!customer) return prev;
  const next = { ...prev };
  if (!next.companyName.trim()) {
    next.companyName = customer.companyName?.trim() || customer.customerName;
  }
  if (!next.phoneNumber.trim() && customer.phoneNumber?.trim()) {
    next.phoneNumber = customer.phoneNumber.trim();
  }
  if (!next.mailId.trim() && customer.email?.trim()) {
    next.mailId = customer.email.trim();
  }
  if (typeSlug === "gst" && !next.applicationRefNo.trim() && customer.gstin?.trim()) {
    next.applicationRefNo = customer.gstin.trim();
  }
  return next;
}

function buildInitialFormData(
  credential: CredentialEntry | null,
  typeColumns: CredentialTypeColumn[],
  defaultCustomer: CustomerLite | undefined,
  typeSlug?: string | null
): FormDataState {
  if (!credential) {
    const empty: FormDataState = {
      companyName: "",
      userIdValue: "",
      password: "",
      applicationRefNo: "",
      fssLicenseNo: "",
      phoneNumber: "",
      mailId: "",
      notes: "",
      customValues: {},
    };
    return applyCustomerDefaults(empty, defaultCustomer, typeSlug);
  }
  const customVals: Record<string, string> = {};
  for (const col of typeColumns) {
    if (
      (col.columnKey === "custom" ||
        ![
          "companyName",
          "userIdValue",
          "password",
          "applicationRefNo",
          "fssLicenseNo",
          "phoneNumber",
          "mailId",
          "notes",
        ].includes(col.columnKey)) &&
      credential.customValues?.[col.id] != null
    ) {
      customVals[col.id] = credential.customValues[col.id] ?? "";
    }
  }
  Object.entries(credential.customValues || {}).forEach(([k, v]) => {
    if (!customVals[k]) customVals[k] = v ?? "";
  });
  return {
    companyName: credential.companyName || "",
    userIdValue: credential.userIdValue || "",
    password: "",
    applicationRefNo: credential.applicationRefNo || "",
    fssLicenseNo: credential.fssLicenseNo || "",
    phoneNumber: credential.phoneNumber || "",
    mailId: credential.mailId || "",
    notes: credential.notes || "",
    customValues: customVals,
  };
}

interface CredentialFormFieldsProps {
  orgId: string;
  credential: CredentialEntry | null;
  credentialTypeId?: string | null;
  typeColumns: CredentialTypeColumn[];
  customColumns: CustomColumn[];
  lockedCustomerId?: string | null;
  lockedCustomerName?: string | null;
  defaultCustomerId?: string | null;
  customers: CustomerLite[];
  allowTypeSelection: boolean;
  types: CredentialType[];
  onClose: () => void;
}

function CredentialFormFields({
  orgId,
  credential,
  credentialTypeId,
  typeColumns,
  customColumns,
  lockedCustomerId,
  lockedCustomerName,
  defaultCustomerId,
  customers,
  allowTypeSelection,
  types,
  onClose,
}: CredentialFormFieldsProps) {
  const isEditing = !!credential;
  const createCredential = useCreateCredential();
  const updateCredential = useUpdateCredential(credential?.id || "", orgId);

  const initialCustomerId =
    lockedCustomerId ?? credential?.customerId ?? defaultCustomerId ?? null;
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(initialCustomerId);

  const initialTypeId =
    credential?.credentialTypeId ??
    credentialTypeId ??
    (allowTypeSelection ? types[0]?.id ?? null : null);
  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(initialTypeId);

  const activeType = useMemo(
    () => types.find((t) => t.id === selectedTypeId) ?? null,
    [types, selectedTypeId]
  );

  const activeTypeColumns = useMemo(() => {
    if (allowTypeSelection && activeType) {
      return activeType.columns;
    }
    return activeType?.columns ?? typeColumns;
  }, [allowTypeSelection, activeType, typeColumns]);

  const initialCustomerObj = useMemo(
    () => customers.find((c) => c.id === initialCustomerId),
    [customers, initialCustomerId]
  );

  const [formData, setFormData] = useState<FormDataState>(() =>
    buildInitialFormData(credential, activeTypeColumns, initialCustomerObj, activeType?.slug)
  );
  const [changePassword, setChangePassword] = useState(false);
  const [errors, setErrors] = useState<{
    phoneNumber?: string;
    customerId?: string;
    companyName?: string;
  }>({});
  const [touched, setTouched] = useState<{ phoneNumber?: boolean }>({});

  const effectiveLockedCustomerName =
    lockedCustomerName ||
    initialCustomerObj?.customerName ||
    credential?.customer?.customerName ||
    null;

  const validatePhoneNumber = (value: string): string | undefined => {
    if (value && !phoneNumberRegex.test(value)) {
      return "Invalid phone number. Use only digits, spaces, hyphens, parentheses, and optional + prefix.";
    }
    return undefined;
  };

  const handleCustomerChange = (nextCustomerId: string | null) => {
    setSelectedCustomerId(nextCustomerId);
    if (nextCustomerId) {
      setErrors((prev) => ({ ...prev, customerId: undefined }));
      if (!isEditing) {
        const picked = customers.find((c) => c.id === nextCustomerId);
        setFormData((prev) => applyCustomerDefaults(prev, picked, activeType?.slug));
      }
    }
  };

  const handleTypeChange = (nextTypeId: string) => {
    setSelectedTypeId(nextTypeId);
    if (!isEditing && selectedCustomerId) {
      const nextType = types.find((t) => t.id === nextTypeId);
      const picked = customers.find((c) => c.id === selectedCustomerId);
      if (nextType?.slug === "gst" && picked?.gstin) {
        setFormData((prev) =>
          prev.applicationRefNo.trim()
            ? prev
            : { ...prev, applicationRefNo: picked.gstin ?? "" }
        );
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedCustomerId) {
      setErrors((prev) => ({ ...prev, customerId: "Please select a customer." }));
      return;
    }

    if (hasCompanyNameColumn && !formData.companyName.trim()) {
      setErrors((prev) => ({ ...prev, companyName: "This field is required." }));
      return;
    }

    const phoneError = validatePhoneNumber(formData.phoneNumber);
    if (phoneError) {
      setErrors((prev) => ({ ...prev, phoneNumber: phoneError }));
      setTouched({ phoneNumber: true });
      return;
    }

    try {
      const effectiveCompanyName = formData.companyName.trim();

      if (isEditing) {
        const updateData: UpdateCredentialInput = {
          customerId: selectedCustomerId,
          companyName: effectiveCompanyName,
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
          customerId: selectedCustomerId,
          credentialTypeId: selectedTypeId || null,
          companyName: effectiveCompanyName,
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
      onClose();
    } catch {
      // Error handled by mutation
    }
  };

  const isLoading = createCredential.isPending || updateCredential.isPending;
  const hasValidationErrors = !!errors.phoneNumber;
  const hasCompanyNameColumn =
    activeTypeColumns.length === 0 ||
    activeTypeColumns.some((col) => col.columnKey === "companyName");
  const missingCustomer = !selectedCustomerId;

  const updateField = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));

    if (field === "companyName" && value.trim()) {
      setErrors((prev) => ({ ...prev, companyName: undefined }));
    }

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
    <>
      <DialogHeader>
        <DialogTitle>{isEditing ? "Edit Credential" : "Add New Credential"}</DialogTitle>
        <DialogDescription>
          {isEditing
            ? "Update the credential information below."
            : "Save portal login details against a customer. Passwords are encrypted at rest."}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 rounded-md border bg-muted/30 p-3 sm:grid-cols-2">
          <div className={cn("space-y-1.5", !(allowTypeSelection && !isEditing && types.length > 0) && "sm:col-span-2")}>
            <Label htmlFor="credential-customer">
              Customer *
            </Label>
            {lockedCustomerId ? (
              <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm">
                <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate font-medium">
                  {effectiveLockedCustomerName ?? "Selected customer"}
                </span>
                {initialCustomerObj?.gstin ? (
                  <Badge variant="outline" className="ml-auto shrink-0 font-mono text-[10px]">
                    {initialCustomerObj.gstin}
                  </Badge>
                ) : null}
              </div>
            ) : (
              <>
                <CustomerPicker
                  id="credential-customer"
                  value={selectedCustomerId}
                  onChange={handleCustomerChange}
                  customers={customers}
                  allowClear={false}
                  placeholder="Select a customer..."
                />
                {errors.customerId ? (
                  <p className="text-xs text-destructive">{errors.customerId}</p>
                ) : !selectedCustomerId ? (
                  <p className="text-xs text-muted-foreground">
                    Each credential must be linked to a customer record.
                  </p>
                ) : null}
              </>
            )}
          </div>

          {allowTypeSelection && !isEditing && types.length > 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="credential-type">Portal / Credential Type</Label>
              <Select
                value={selectedTypeId ?? ""}
                onValueChange={handleTypeChange}
              >
                <SelectTrigger id="credential-type" className="bg-background">
                  <SelectValue placeholder="Select portal type..." />
                </SelectTrigger>
                <SelectContent>
                  {types.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {activeTypeColumns.length > 0 ? (
            activeTypeColumns.map((col) => {
              const isPassword = col.columnKey === "password" || col.isPasswordColumn;
              const val =
                col.columnKey === "companyName"
                  ? formData.companyName
                  : col.columnKey === "userIdValue"
                    ? formData.userIdValue
                    : col.columnKey === "password"
                      ? formData.password
                      : col.columnKey === "applicationRefNo"
                        ? formData.applicationRefNo
                        : col.columnKey === "fssLicenseNo"
                          ? formData.fssLicenseNo
                          : col.columnKey === "phoneNumber"
                            ? formData.phoneNumber
                            : col.columnKey === "mailId"
                              ? formData.mailId
                              : col.columnKey === "notes"
                                ? formData.notes
                                : formData.customValues[col.id] || "";
              const onChange = (v: string) => {
                if (col.columnKey === "companyName") updateField("companyName", v);
                else if (col.columnKey === "userIdValue") updateField("userIdValue", v);
                else if (col.columnKey === "password") updateField("password", v);
                else if (col.columnKey === "applicationRefNo") updateField("applicationRefNo", v);
                else if (col.columnKey === "fssLicenseNo") updateField("fssLicenseNo", v);
                else if (col.columnKey === "phoneNumber") updateField("phoneNumber", v);
                else if (col.columnKey === "mailId") updateField("mailId", v);
                else if (col.columnKey === "notes") updateField("notes", v);
                else updateCustomValue(col.id, v);
              };
              const isCompanyName = col.columnKey === "companyName";
              if (col.columnKey === "password" && isEditing && credential?.hasPassword) {
                return (
                  <div key={col.id} className="space-y-2 sm:col-span-2">
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="changePassword"
                        checked={changePassword}
                        onCheckedChange={(c) => setChangePassword(c === true)}
                      />
                      <Label htmlFor="changePassword" className="cursor-pointer">
                        Change password
                      </Label>
                    </div>
                    {changePassword && (
                      <PasswordInput
                        id="password"
                        value={formData.password}
                        onChange={(e) => updateField("password", e.target.value)}
                        placeholder="Enter new password"
                      />
                    )}
                  </div>
                );
              }
              return (
                <div
                  key={col.id}
                  className={cn(
                    "space-y-2",
                    (col.columnKey === "mailId" || col.columnKey === "notes") && "sm:col-span-2"
                  )}
                >
                  <Label
                    htmlFor={col.id}
                    className={
                      col.columnKey === "phoneNumber" && errors.phoneNumber
                        ? "text-destructive"
                        : ""
                    }
                  >
                    {col.columnName} {isCompanyName && "*"}
                  </Label>
                  {isPassword ? (
                    <PasswordInput
                      id={col.id}
                      value={val}
                      onChange={(e) => onChange(e.target.value)}
                      placeholder={col.columnName}
                      required={isCompanyName}
                    />
                  ) : col.columnKey === "phoneNumber" ? (
                    <>
                      <Input
                        id={col.id}
                        type="tel"
                        value={val}
                        onChange={(e) => onChange(e.target.value)}
                        onBlur={handlePhoneBlur}
                        placeholder="+91 XXXXX XXXXX"
                        className={cn(
                          touched.phoneNumber &&
                            errors.phoneNumber &&
                            "border-destructive focus-visible:ring-destructive"
                        )}
                      />
                      {touched.phoneNumber && errors.phoneNumber && (
                        <p className="text-sm text-destructive">{errors.phoneNumber}</p>
                      )}
                    </>
                  ) : col.columnKey === "mailId" ? (
                    <Input
                      id={col.id}
                      type="email"
                      value={val}
                      onChange={(e) => onChange(e.target.value)}
                      placeholder="contact@example.com"
                      required={isCompanyName}
                    />
                  ) : col.columnKey === "notes" ? (
                    <Textarea
                      id={col.id}
                      value={val}
                      onChange={(e) => onChange(e.target.value)}
                      placeholder="Additional notes..."
                      rows={2}
                    />
                  ) : col.columnType === "password" ? (
                    <PasswordInput
                      id={col.id}
                      value={val}
                      onChange={(e) => onChange(e.target.value)}
                      placeholder={col.columnName}
                      required={isCompanyName}
                    />
                  ) : col.columnType === "date" ? (
                    <Input
                      id={col.id}
                      type="date"
                      value={val}
                      onChange={(e) => onChange(e.target.value)}
                      required={isCompanyName}
                    />
                  ) : col.columnType === "number" ? (
                    <Input
                      id={col.id}
                      type="number"
                      value={val}
                      onChange={(e) => onChange(e.target.value)}
                      placeholder={col.columnName}
                      required={isCompanyName}
                    />
                  ) : col.columnType === "email" ? (
                    <Input
                      id={col.id}
                      type="email"
                      value={val}
                      onChange={(e) => onChange(e.target.value)}
                      placeholder={col.columnName}
                      required={isCompanyName}
                    />
                  ) : col.columnType === "url" ? (
                    <Input
                      id={col.id}
                      type="url"
                      value={val}
                      onChange={(e) => onChange(e.target.value)}
                      placeholder="https://..."
                      required={isCompanyName}
                    />
                  ) : (
                    <>
                      <Input
                        id={col.id}
                        value={val}
                        onChange={(e) => onChange(e.target.value)}
                        placeholder={col.columnName}
                        required={isCompanyName}
                        className={cn(
                          isCompanyName &&
                            errors.companyName &&
                            "border-destructive focus-visible:ring-destructive"
                        )}
                      />
                      {isCompanyName && errors.companyName && (
                        <p className="text-sm text-destructive">{errors.companyName}</p>
                      )}
                    </>
                  )}
                </div>
              );
            })
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="companyName">Company Name *</Label>
                <Input
                  id="companyName"
                  value={formData.companyName}
                  onChange={(e) => updateField("companyName", e.target.value)}
                  placeholder="Enter company name"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="userIdValue">User ID / Username</Label>
                <Input
                  id="userIdValue"
                  value={formData.userIdValue}
                  onChange={(e) => updateField("userIdValue", e.target.value)}
                  placeholder="Login username"
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                {isEditing && credential?.hasPassword ? (
                  <>
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="changePassword"
                        checked={changePassword}
                        onCheckedChange={(c) => setChangePassword(c === true)}
                      />
                      <Label htmlFor="changePassword" className="cursor-pointer">
                        Change password
                      </Label>
                    </div>
                    {changePassword && (
                      <PasswordInput
                        id="password"
                        value={formData.password}
                        onChange={(e) => updateField("password", e.target.value)}
                        placeholder="Enter new password"
                      />
                    )}
                  </>
                ) : (
                  <>
                    <Label htmlFor="password">Password</Label>
                    <PasswordInput
                      id="password"
                      value={formData.password}
                      onChange={(e) => updateField("password", e.target.value)}
                      placeholder="Enter password (encrypted)"
                    />
                  </>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="applicationRefNo">Application Ref No</Label>
                <Input
                  id="applicationRefNo"
                  value={formData.applicationRefNo}
                  onChange={(e) => updateField("applicationRefNo", e.target.value)}
                  placeholder="Reference number"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="fssLicenseNo">FSS License No</Label>
                <Input
                  id="fssLicenseNo"
                  value={formData.fssLicenseNo}
                  onChange={(e) => updateField("fssLicenseNo", e.target.value)}
                  placeholder="FSS license number"
                />
              </div>
              <div className="space-y-2">
                <Label
                  htmlFor="phoneNumber"
                  className={touched.phoneNumber && errors.phoneNumber ? "text-destructive" : ""}
                >
                  Phone Number
                </Label>
                <Input
                  id="phoneNumber"
                  type="tel"
                  value={formData.phoneNumber}
                  onChange={(e) => updateField("phoneNumber", e.target.value)}
                  onBlur={handlePhoneBlur}
                  placeholder="+91 XXXXX XXXXX"
                  className={cn(
                    touched.phoneNumber &&
                      errors.phoneNumber &&
                      "border-destructive focus-visible:ring-destructive"
                  )}
                />
                {touched.phoneNumber && errors.phoneNumber && (
                  <p className="text-sm text-destructive">{errors.phoneNumber}</p>
                )}
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="mailId">Email ID</Label>
                <Input
                  id="mailId"
                  type="email"
                  value={formData.mailId}
                  onChange={(e) => updateField("mailId", e.target.value)}
                  placeholder="contact@example.com"
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="notes">Notes</Label>
                <Textarea
                  id="notes"
                  value={formData.notes}
                  onChange={(e) => updateField("notes", e.target.value)}
                  placeholder="Additional notes..."
                  rows={2}
                />
              </div>
            </>
          )}

          {customColumns.length > 0 && !selectedTypeId && !credential?.credentialTypeId && (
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
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={isLoading}
            loadingText={isEditing ? "Saving credential..." : "Creating credential..."}
            disabled={
              isLoading ||
              missingCustomer ||
              (hasCompanyNameColumn && !formData.companyName.trim()) ||
              hasValidationErrors
            }
          >
            {isEditing ? "Save Changes" : "Create Credential"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

export function CredentialFormDialog({
  open,
  onOpenChange,
  orgId,
  credential,
  credentialTypeId,
  typeColumns = [],
  customColumns,
  lockedCustomerId = null,
  lockedCustomerName = null,
  defaultCustomerId = null,
  customers: customersProp,
  allowTypeSelection = false,
  types = [],
}: CredentialFormDialogProps) {
  const shouldFetchCustomers = open && !lockedCustomerId && !customersProp;
  const { data: fetchedCustomers = [] } = useCustomers({
    isActive: true,
    enabled: shouldFetchCustomers,
  });

  const resolvedCustomers = useMemo(() => {
    if (customersProp) return customersProp;
    return sortCustomersByName(fetchedCustomers.map(toCustomerLite));
  }, [customersProp, fetchedCustomers]);

  const typeColumnIds = typeColumns.map((c) => c.id).join("-");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        {open && (
          <CredentialFormFields
            key={`${credential?.id ?? "new"}-${credentialTypeId ?? ""}-${lockedCustomerId ?? ""}-${defaultCustomerId ?? ""}-${typeColumnIds}`}
            orgId={orgId}
            credential={credential}
            credentialTypeId={credentialTypeId}
            typeColumns={typeColumns}
            customColumns={customColumns}
            lockedCustomerId={lockedCustomerId}
            lockedCustomerName={lockedCustomerName}
            defaultCustomerId={defaultCustomerId}
            customers={resolvedCustomers}
            allowTypeSelection={allowTypeSelection}
            types={types}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
