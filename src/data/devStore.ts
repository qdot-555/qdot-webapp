/**
 * Development-mode persistent store.
 * Uses globalThis to survive Next.js hot-reloads during development.
 * This allows in-memory data to persist across requests and module re-evaluations.
 */

// Type definitions for stored data
export type DevProfileData = {
  email: string;
  displayName: string;
  jobTitle: string;
  department: string;
  phoneNumber: string;
  bio: string;
  avatarUrl: string;
  createdAt: string;
  updatedAt: string;
};

export type DevCompanyProfileData = {
  id: string;
  orgId: string;
  companyName: string;
  logoUrl: string;
  tagline: string;
  tradeName: string;
  gstNumber: string;
  panNumber: string;
  address: string;
  companyEmail: string;
  companyPhone: string;
  businessType: string;
  website: string;
  billingAddress: string;
  shippingAddress: string;
  subsidiaryInfo: { name: string; businessType?: string; website?: string; isDefault?: boolean }[];
  branchInfo: { name: string; address?: string; phone?: string; email?: string }[];
  isDefault: string;
  createdAt: string;
  updatedAt: string;
};

// Store interface
interface DevStore {
  profiles: Map<string, DevProfileData>;
  companyProfiles: Map<string, DevCompanyProfileData>;
}

// Extend globalThis to include our dev store
declare global {
  // eslint-disable-next-line no-var
  var __devStore: DevStore | undefined;
}

// Initialize or get the global dev store
function getDevStore(): DevStore {
  if (!globalThis.__devStore) {
    globalThis.__devStore = {
      profiles: new Map<string, DevProfileData>(),
      companyProfiles: new Map<string, DevCompanyProfileData>(),
    };
  }
  return globalThis.__devStore;
}

// Export store accessors
export const devStore = {
  get profiles(): Map<string, DevProfileData> {
    return getDevStore().profiles;
  },
  get companyProfiles(): Map<string, DevCompanyProfileData> {
    return getDevStore().companyProfiles;
  },
};

// Helper to check if we should use dev store
export function isDevMode(): boolean {
  return process.env.DEV_MODE === "true" || !process.env.DATABASE_URL;
}

// Constants for dev mode
export const DEV_ORG_ID = "dev-org-id";
export const DEV_COMPANY_ID = "dev-company-id";

