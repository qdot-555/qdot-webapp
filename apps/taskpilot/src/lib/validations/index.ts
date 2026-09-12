/**
 * Validation utilities barrel export
 */

export {
  validateEmail,
  validateName,
  validatePhone,
  validatePinCode,
  validatePassword,
  validatePasswordLogin,
  validateOtp,
  validateConfirmPassword,
  validateOptionalText,
  checkPasswordRequirements,
  getPasswordStrength,
  VALIDATION,
  type ValidationResult,
  type PasswordRequirements,
} from "./form-validation";

// Profile validation schemas and types
export {
  // Personal profile
  profileSchema,
  profileFormDefaults,
  type ProfileFormValues,
  type ProfileData,
  // Bank details types
  accountTypeOptions,
  accountHolderTypeOptions,
  type AccountType,
  type AccountHolderType,
  // Company profile
  companyProfileSchema,
  subsidiarySchema,
  companyProfileFormDefaults,
  type CompanyProfileFormValues,
  type CompanyProfileData,
  type SubsidiaryInfo,
  // Utilities
  getInitials,
} from "./profile";

// Customer validation schemas and types
export {
  customerSchema,
  customerFormDefaults,
  createCustomerSchema,
  updateCustomerSchema,
  balanceTypeOptions,
  type CustomerFormValues,
  type CustomerData,
  type BalanceType,
  type CreateCustomerInput,
  type UpdateCustomerInput,
} from "./customer";

export {
  companyFeaturesSchema,
  companyStatutorySchema,
  gstRegistrationSchema,
  type CompanyFeaturesFormValues,
  type CompanyStatutoryFormValues,
  type GstRegistrationFormValues,
} from "./company-statutory";

