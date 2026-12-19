/**
 * Customer validation schemas and types
 * Used for CustomerForm and Customer Management
 */

import { z } from "zod";
import { GSTIN_CHECKSUM_MESSAGE, gstinChecksumOkOrEmpty } from "@/lib/gstin";

// ============================================================================
// GSTIN Validation
// ============================================================================

/**
 * GSTIN validation regex - Indian GST Identification Number format
 * Format: 2 digits (state code) + 10 chars (PAN) + 1 digit + Z + 1 alphanumeric
 * Example: 27AAPFU0939F1ZV
 */
const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

// ============================================================================
// Balance Type Options
// ============================================================================

/** Balance type values */
const balanceTypeValues = ["debit", "credit"] as const;
export type BalanceType = (typeof balanceTypeValues)[number];

/** Balance type options for Select component */
export const balanceTypeOptions = [
  { value: "debit" as const, label: "Debit (Customer owes you)" },
  { value: "credit" as const, label: "Credit (You owe customer)" },
];

// ============================================================================
// Customer Schema
// ============================================================================

/**
 * Zod schema for customer form validation
 */
export const customerSchema = z.object({
  // Individual Customer Details (Required)
  customerName: z.string()
    .min(1, "Customer name is required")
    .max(200, "Customer name must be 200 characters or less"),
  phoneNumber: z.string()
    .min(1, "Phone number is required")
    .max(20, "Phone number must be 20 characters or less"),
  email: z.string()
    .min(1, "Email is required")
    .email("Please enter a valid email address")
    .max(100, "Email must be 100 characters or less"),

  // Company Details (Optional)
  companyName: z.string()
    .max(200, "Company name must be 200 characters or less")
    .optional()
    .nullable()
    .or(z.literal("")),
  companyAddress: z.string()
    .max(500, "Company address must be 500 characters or less")
    .optional()
    .nullable()
    .or(z.literal("")),
  companyPhone: z.string()
    .max(20, "Company phone must be 20 characters or less")
    .optional()
    .nullable()
    .or(z.literal("")),
  gstin: z.string()
    .max(15, "GSTIN must be 15 characters")
    .refine((val) => !val || val === "" || gstinRegex.test(val.toUpperCase()), {
      message: "Invalid GSTIN format (e.g., 27AAPFU0939F1ZV)",
    })
    .refine((val) => gstinChecksumOkOrEmpty(val, gstinRegex), { message: GSTIN_CHECKSUM_MESSAGE })
    .optional()
    .nullable()
    .or(z.literal("")),

  // Financial Fields (Optional)
  openingBalance: z.string()
    .max(20, "Opening balance must be 20 characters or less")
    .regex(/^[0-9]*\.?[0-9]*$/, "Opening balance must be a valid number")
    .optional()
    .nullable()
    .or(z.literal("")),
  balanceType: z.enum(balanceTypeValues).optional().nullable(),
});

/** Form values inferred from the customer schema */
export type CustomerFormValues = z.infer<typeof customerSchema>;

/** Customer data structure returned from API */
export type CustomerData = {
  id: string;
  orgId: string;
  workspaceId: string | null;
  customerName: string;
  phoneNumber: string;
  email: string;
  companyName: string | null;
  companyAddress: string | null;
  companyPhone: string | null;
  gstin: string | null;
  openingBalance: string | null;
  balanceType: BalanceType | null;
  isActive: boolean;
  userId?: string | null;
  createdByUserId: string;
  removedAt?: string | null;
  removedByUserId?: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Default values for customer form */
export const customerFormDefaults: CustomerFormValues = {
  customerName: "",
  phoneNumber: "",
  email: "",
  companyName: "",
  companyAddress: "",
  companyPhone: "",
  gstin: "",
  openingBalance: "",
  balanceType: null,
};

// ============================================================================
// API Schemas
// ============================================================================

/** Schema for creating a customer (API) */
export const createCustomerSchema = customerSchema;

/** Schema for updating a customer (API) - all fields optional except required ones */
export const updateCustomerSchema = customerSchema.partial().extend({
  customerName: z.string().min(1).max(200).optional(),
  phoneNumber: z.string().min(1).max(20).optional(),
  email: z.string().email().max(100).optional(),
  isActive: z.boolean().optional(),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

