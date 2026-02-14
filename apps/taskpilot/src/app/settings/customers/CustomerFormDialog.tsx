"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion } from "framer-motion";
import { Loader2, User, Building2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { Separator } from "@/components/ui/separator";
import {
  customerSchema,
  customerFormDefaults,
  balanceTypeOptions,
  type CustomerFormValues,
  type CustomerData,
} from "@/lib/validations";
import { useCreateCustomer, useUpdateCustomer } from "@/lib/hooks/useCustomers";

// ============================================================================
// Types
// ============================================================================

interface CustomerFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer: CustomerData | null;
}

// ============================================================================
// Form Section Components
// ============================================================================

function FormSection({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <Icon className="h-4 w-4" />
        {title}
      </div>
      {children}
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

export default function CustomerFormDialog({
  open,
  onOpenChange,
  customer,
}: CustomerFormDialogProps) {
  const isEditing = !!customer;

  // Mutations
  const createCustomer = useCreateCustomer();
  const updateCustomer = useUpdateCustomer(customer?.id || "");

  // Form setup
  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: customerFormDefaults,
  });

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = form;

  // Reset form when dialog opens/closes or customer changes
  useEffect(() => {
    if (open) {
      if (customer) {
        reset({
          customerName: customer.customerName,
          phoneNumber: customer.phoneNumber,
          email: customer.email,
          companyName: customer.companyName || "",
          companyAddress: customer.companyAddress || "",
          companyPhone: customer.companyPhone || "",
          gstin: customer.gstin || "",
          openingBalance: customer.openingBalance || "",
          balanceType: customer.balanceType || undefined,
        });
      } else {
        reset(customerFormDefaults);
      }
    }
  }, [open, customer, reset]);

  // Handle form submission
  const onSubmit = async (data: CustomerFormValues) => {
    try {
      if (isEditing) {
        await updateCustomer.mutateAsync(data);
      } else {
        await createCustomer.mutateAsync(data);
      }
      onOpenChange(false);
    } catch {
      // Error handled by mutation
    }
  };

  const isPending = createCustomer.isPending || updateCustomer.isPending;
  const balanceType = watch("balanceType");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit Customer" : "Add New Customer"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Update the customer information below."
              : "Fill in the customer details. Required fields are marked with *."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {/* Individual Customer Information */}
          <FormSection title="Customer Information" icon={User}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="customerName">
                  Customer Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="customerName"
                  placeholder="Enter customer name"
                  {...register("customerName")}
                />
                {errors.customerName && (
                  <p className="text-sm text-destructive">{errors.customerName.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="email">
                  Email Address <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="customer@example.com"
                  {...register("email")}
                />
                {errors.email && (
                  <p className="text-sm text-destructive">{errors.email.message}</p>
                )}
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="phoneNumber">
                  Phone Number <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="phoneNumber"
                  type="tel"
                  placeholder="Enter phone number"
                  {...register("phoneNumber")}
                />
                {errors.phoneNumber && (
                  <p className="text-sm text-destructive">{errors.phoneNumber.message}</p>
                )}
              </div>
            </div>
          </FormSection>

          <Separator />

          {/* Company Details Section */}
          <FormSection title="Company Details (Optional)" icon={Building2}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="companyName">Company Name</Label>
                <Input
                  id="companyName"
                  placeholder="Enter company name"
                  {...register("companyName")}
                />
                {errors.companyName && (
                  <p className="text-sm text-destructive">{errors.companyName.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="companyPhone">Company Phone</Label>
                <Input
                  id="companyPhone"
                  type="tel"
                  placeholder="Enter company phone"
                  {...register("companyPhone")}
                />
                {errors.companyPhone && (
                  <p className="text-sm text-destructive">{errors.companyPhone.message}</p>
                )}
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="companyAddress">Company Address</Label>
                <Textarea
                  id="companyAddress"
                  placeholder="Enter company address"
                  rows={2}
                  {...register("companyAddress")}
                />
                {errors.companyAddress && (
                  <p className="text-sm text-destructive">{errors.companyAddress.message}</p>
                )}
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="gstin">GSTIN (GST Identification Number)</Label>
                <Input
                  id="gstin"
                  placeholder="e.g., 22AAAAA0000A1Z5"
                  className="font-mono uppercase"
                  {...register("gstin")}
                />
                {errors.gstin && (
                  <p className="text-sm text-destructive">{errors.gstin.message}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  15-character alphanumeric GST identification number
                </p>
              </div>
            </div>
          </FormSection>

          <Separator />

          {/* Financial Fields Section */}
          <FormSection title="Financial Information (Optional)" icon={Wallet}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="openingBalance">Opening Balance</Label>
                <Input
                  id="openingBalance"
                  type="text"
                  placeholder="0.00"
                  {...register("openingBalance")}
                />
                {errors.openingBalance && (
                  <p className="text-sm text-destructive">{errors.openingBalance.message}</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="balanceType">Balance Type</Label>
                <Select
                  value={balanceType || ""}
                  onValueChange={(value) =>
                    setValue("balanceType", value as "debit" | "credit" | undefined)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    {balanceTypeOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.balanceType && (
                  <p className="text-sm text-destructive">{errors.balanceType.message}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Debit = Customer owes you, Credit = You owe customer
                </p>
              </div>
            </div>
          </FormSection>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {isEditing ? "Updating..." : "Creating..."}
                </>
              ) : isEditing ? (
                "Update Customer"
              ) : (
                "Create Customer"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

