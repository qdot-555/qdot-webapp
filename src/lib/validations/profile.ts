/**
 * Profile validation schemas and types
 * Shared between ProfileForm, ProfileModal, and CompanyProfileForm
 */

import { z } from "zod";

// ============================================================================
// Personal Profile Schema & Types
// ============================================================================

/**
 * PAN validation regex - Indian Permanent Account Number format
 * Format: 5 letters + 4 digits + 1 letter (e.g., ABCDE1234F)
 */
const panRegex = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

/**
 * IFSC validation regex - Indian Financial System Code format
 * Format: 4 letters (bank code) + 0 + 6 alphanumeric characters (branch code)
 * Example: SBIN0001234, HDFC0000001
 */
const ifscRegex = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/** Account type options */
export const accountTypeOptions = ["savings", "current", "salary"] as const;
export type AccountType = (typeof accountTypeOptions)[number];

/** Account holder type options */
export const accountHolderTypeOptions = ["primary", "joint"] as const;
export type AccountHolderType = (typeof accountHolderTypeOptions)[number];

/**
 * Zod schema for personal profile form validation
 */
export const profileSchema = z.object({
  displayName: z.string().min(1, "Name is required").max(100, "Name must be 100 characters or less"),
  jobTitle: z.string().max(100, "Job title must be 100 characters or less").optional().nullable(),
  department: z.string().max(100, "Department must be 100 characters or less").optional().nullable(),
  phoneNumber: z.string().max(20, "Phone number must be 20 characters or less").optional().nullable(),
  address: z.string().max(500, "Address must be 500 characters or less").optional().nullable(),
  city: z.string().max(100, "City must be 100 characters or less").optional().nullable(),
  state: z.string().max(100, "State must be 100 characters or less").optional().nullable(),
  country: z.string().max(100, "Country must be 100 characters or less").optional().nullable(),
  pinCode: z.string().max(20, "Pin code must be 20 characters or less").optional().nullable(),
  pan: z.string()
    .max(10, "PAN must be 10 characters")
    .refine((val) => !val || val === "" || panRegex.test(val.toUpperCase()), {
      message: "Invalid PAN format (e.g., ABCDE1234F)",
    })
    .optional()
    .nullable(),
  consentGiven: z.enum(["true", "false"]).optional(),
  bio: z.string().max(500, "Bio must be 500 characters or less").optional().nullable(),
  avatarUrl: z.string().url("Please enter a valid URL").max(500).optional().nullable().or(z.literal("")),
  // Bank Details
  bankAccountNumber: z.string()
    .max(20, "Account number must be 20 characters or less")
    .regex(/^[0-9]*$/, "Account number must contain only digits")
    .optional()
    .nullable()
    .or(z.literal("")),
  confirmBankAccountNumber: z.string()
    .max(20, "Account number must be 20 characters or less")
    .optional()
    .nullable()
    .or(z.literal("")),
  ifscCode: z.string()
    .max(11, "IFSC code must be 11 characters")
    .refine((val) => !val || val === "" || ifscRegex.test(val.toUpperCase()), {
      message: "Invalid IFSC format (e.g., SBIN0001234)",
    })
    .optional()
    .nullable()
    .or(z.literal("")),
  accountType: z.enum(accountTypeOptions).optional().nullable(),
  accountHolderType: z.enum(accountHolderTypeOptions).optional().nullable(),
}).refine(
  (data) => {
    // If either account number field has a value, they must match
    if (data.bankAccountNumber && data.confirmBankAccountNumber) {
      return data.bankAccountNumber === data.confirmBankAccountNumber;
    }
    return true;
  },
  {
    message: "Account numbers do not match",
    path: ["confirmBankAccountNumber"],
  }
);

/** Form values inferred from the profile schema */
export type ProfileFormValues = z.infer<typeof profileSchema>;

/** Profile data structure returned from API */
export type ProfileData = {
  email: string;
  displayName: string;
  jobTitle: string | null;
  department: string | null;
  phoneNumber: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  pinCode: string | null;
  pan: string | null;
  consentGiven: string | null;
  bio: string | null;
  avatarUrl: string | null;
  // Bank Details
  bankAccountNumber: string | null;
  ifscCode: string | null;
  accountType: AccountType | null;
  accountHolderType: AccountHolderType | null;
};

/** Default values for profile form */
export const profileFormDefaults: ProfileFormValues = {
  displayName: "",
  jobTitle: "",
  department: "",
  phoneNumber: "",
  address: "",
  city: "",
  state: "",
  country: "",
  pinCode: "",
  pan: "",
  consentGiven: "false",
  bio: "",
  avatarUrl: "",
  // Bank Details
  bankAccountNumber: "",
  confirmBankAccountNumber: "",
  ifscCode: "",
  accountType: null,
  accountHolderType: null,
};

// ============================================================================
// Company Profile Schema & Types
// ============================================================================

/** Schema for subsidiary company entries */
export const subsidiarySchema = z.object({
  name: z.string().min(1, "Subsidiary name is required"),
  businessType: z.string().optional(),
  website: z.string().url("Please enter a valid URL").optional().or(z.literal("")),
  isDefault: z.boolean().optional(),
});

/** Schema for branch office entries */
export const branchSchema = z.object({
  name: z.string().min(1, "Branch name is required"),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email("Please enter a valid email").optional().or(z.literal("")),
});

/**
 * Zod schema for company profile form validation
 */
export const companyProfileSchema = z.object({
  companyName: z.string().min(1, "Company name is required").max(200, "Company name must be 200 characters or less"),
  logoUrl: z.string().url("Please enter a valid URL").max(500).optional().nullable().or(z.literal("")),
  tagline: z.string().max(500, "Tagline must be 500 characters or less").optional().nullable(),
  tradeName: z.string().max(200, "Trade name must be 200 characters or less").optional().nullable(),
  gstNumber: z.string().max(50, "GST number must be 50 characters or less").optional().nullable(),
  panNumber: z.string().max(20, "PAN number must be 20 characters or less").optional().nullable(),
  address: z.string().max(500, "Address must be 500 characters or less").optional().nullable(),
  companyEmail: z.string().email("Please enter a valid email").max(100).optional().nullable().or(z.literal("")),
  companyPhone: z.string().max(20, "Phone must be 20 characters or less").optional().nullable(),
  businessType: z.string().max(100, "Business type must be 100 characters or less").optional().nullable(),
  website: z.string().url("Please enter a valid URL").max(200).optional().nullable().or(z.literal("")),
  billingAddress: z.string().max(500, "Billing address must be 500 characters or less").optional().nullable(),
  shippingAddress: z.string().max(500, "Shipping address must be 500 characters or less").optional().nullable(),
  subsidiaryInfo: z.array(subsidiarySchema).optional().nullable(),
  branchInfo: z.array(branchSchema).optional().nullable(),
  isDefault: z.enum(["true", "false"]).optional(),
});

/** Form values inferred from company profile schema */
export type CompanyProfileFormValues = z.infer<typeof companyProfileSchema>;

/** Subsidiary entry type */
export type SubsidiaryInfo = z.infer<typeof subsidiarySchema>;

/** Branch entry type */
export type BranchInfo = z.infer<typeof branchSchema>;

/** Company profile data structure returned from API */
export type CompanyProfileData = {
  id: string;
  orgId: string;
  companyName: string;
  logoUrl: string | null;
  tagline: string | null;
  tradeName: string | null;
  gstNumber: string | null;
  panNumber: string | null;
  address: string | null;
  companyEmail: string | null;
  companyPhone: string | null;
  businessType: string | null;
  website: string | null;
  billingAddress: string | null;
  shippingAddress: string | null;
  subsidiaryInfo: SubsidiaryInfo[] | null;
  branchInfo: BranchInfo[] | null;
  isDefault: string | null;
};

/** Default values for company profile form */
export const companyProfileFormDefaults: CompanyProfileFormValues = {
  companyName: "",
  logoUrl: "",
  tagline: "",
  tradeName: "",
  gstNumber: "",
  panNumber: "",
  address: "",
  companyEmail: "",
  companyPhone: "",
  businessType: "",
  website: "",
  billingAddress: "",
  shippingAddress: "",
  subsidiaryInfo: [],
  branchInfo: [],
  isDefault: "false",
};

// ============================================================================
// Shared Utilities
// ============================================================================

/**
 * Get initials from a name (e.g., "John Doe" -> "JD")
 */
export function getInitials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

