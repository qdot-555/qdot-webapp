/**
 * Profile validation schemas and types
 * Shared between ProfileForm, ProfileModal, and CompanyProfileForm
 */

import { z } from "zod";

// ============================================================================
// Personal Profile Schema & Types
// ============================================================================

/**
 * Zod schema for personal profile form validation
 */
export const profileSchema = z.object({
  displayName: z.string().min(1, "Name is required").max(100, "Name must be 100 characters or less"),
  jobTitle: z.string().max(100, "Job title must be 100 characters or less").optional().nullable(),
  department: z.string().max(100, "Department must be 100 characters or less").optional().nullable(),
  phoneNumber: z.string().max(20, "Phone number must be 20 characters or less").optional().nullable(),
  bio: z.string().max(500, "Bio must be 500 characters or less").optional().nullable(),
  avatarUrl: z.string().url("Please enter a valid URL").max(500).optional().nullable().or(z.literal("")),
});

/** Form values inferred from the profile schema */
export type ProfileFormValues = z.infer<typeof profileSchema>;

/** Profile data structure returned from API */
export type ProfileData = {
  email: string;
  displayName: string;
  jobTitle: string | null;
  department: string | null;
  phoneNumber: string | null;
  bio: string | null;
  avatarUrl: string | null;
};

/** Default values for profile form */
export const profileFormDefaults: ProfileFormValues = {
  displayName: "",
  jobTitle: "",
  department: "",
  phoneNumber: "",
  bio: "",
  avatarUrl: "",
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

