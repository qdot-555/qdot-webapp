/**
 * Validation utilities barrel export
 */

export {
  validateEmail,
  validateName,
  validatePhone,
  validatePinCode,
  validatePassword,
  validateConfirmPassword,
  validateOptionalText,
  checkPasswordRequirements,
  getPasswordStrength,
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
  // Company profile
  companyProfileSchema,
  subsidiarySchema,
  branchSchema,
  companyProfileFormDefaults,
  type CompanyProfileFormValues,
  type CompanyProfileData,
  type SubsidiaryInfo,
  type BranchInfo,
  // Utilities
  getInitials,
} from "./profile";

