/**
 * Centralized constants for HTTP status codes and API error messages.
 * Use these instead of magic numbers and repeated strings.
 */

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  GONE: 410,
  UNPROCESSABLE_ENTITY: 422,
  INTERNAL_SERVER_ERROR: 500,
} as const;

export const API_ERRORS = {
  // Generic
  UNAUTHORIZED: "Unauthorized",
  NOT_FOUND: "Not found",
  INVALID_JSON: "Invalid JSON",
  FAILED_TO_FETCH: "Failed to fetch",
  FAILED_TO_SAVE: "Failed to save",

  // Profile
  PROFILE_LOAD: "Failed to load profile",
  PROFILE_UPDATE: "Failed to update profile",
  PROFILE_IDENTITY_VERIFICATION_START:
    "Failed to verify PAN with Setu",

  // Company
  COMPANY_PROFILE_LOAD: "Failed to load company profile",
  COMPANY_PROFILE_UPDATE: "Failed to update company profile",
  COMPANY_IDENTITY_VERIFICATION_START:
    "Failed to verify GSTIN with Setu",
  COMPANY_PAN_VERIFICATION_START:
    "Failed to verify company PAN with Setu",
  COMPANY_FEATURES_LOAD: "Failed to load company features",
  COMPANY_FEATURES_UPDATE: "Failed to update company features",
  COMPANY_STATUTORY_LOAD: "Failed to load statutory details",
  COMPANY_STATUTORY_UPDATE: "Failed to update statutory details",
  COMPANY_GST_LOAD: "Failed to load GST registrations",
  COMPANY_GST_CREATE: "Failed to create GST registration",
  COMPANY_GST_UPDATE: "Failed to update GST registration",
  COMPANY_GST_DELETE: "Failed to delete GST registration",
  COMPANY_PRICE_LEVELS_LOAD: "Failed to load price levels",
  COMPANY_PRICE_LEVELS_CREATE: "Failed to create price level",
  COMPANY_PRICE_LEVELS_UPDATE: "Failed to update price level",
  COMPANY_PRICE_LEVELS_DELETE: "Failed to delete price level",

  // Tasks
  TASK_CREATE: "Failed to create task",
  TASK_UPDATE: "Failed to update task",
  TASK_DELETE: "Failed to delete task",
  TASKS_LOAD: "Failed to load tasks",

  // Boards & columns
  BOARDS_LOAD: "Failed to load boards",
  BOARD_LOAD: "Failed to load board",
  BOARD_CREATE: "Failed to create board",
  BOARD_DELETE: "Failed to delete board",
  COLUMN_CREATE: "Failed to create column",
  COLUMN_UPDATE: "Failed to update column",
  COLUMN_DELETE: "Failed to delete column",

  // Workspaces
  WORKSPACES_LOAD: "Failed to load workspaces",
  WORKSPACE_SWITCH: "Failed to switch workspace",

  // Organizations
  ORG_LOAD: "Failed to load organization",
  ORG_UPDATE: "Failed to update organization",
  MEMBERS_LOAD: "Failed to load members",
  BRANCHES_LOAD: "Failed to load branches",
  BRANCH_FETCH: "Failed to fetch branch",
  BRANCH_CREATE: "Failed to create branch",
  BRANCH_UPDATE: "Failed to update branch",
  BRANCH_DELETE: "Failed to delete branch",
  BRANCH_REORDER: "Failed to reorder branches",

  // Credentials
  CREDENTIALS_LOAD: "Failed to load credentials",
  CREDENTIAL_CREATE: "Failed to create credential",
  CREDENTIAL_UPDATE: "Failed to update credential",
  CREDENTIAL_DELETE: "Failed to delete credential",

  // Customers
  CUSTOMERS_LOAD: "Failed to load customers",
  CUSTOMER_CREATE: "Failed to create customer",
  CUSTOMER_UPDATE: "Failed to update customer",
  CUSTOMER_DELETE: "Failed to remove customer",
  CUSTOMER_RESTORE: "Failed to restore customer",

  // Invitations
  INVITATION_LOAD: "Failed to load invitation",
  INVITATION_ACCEPT: "Failed to accept invitation",
  INVITATION_DECLINE: "Failed to decline invitation",

  // User preferences
  PREFERENCES_LOAD: "Failed to load preferences",
  PREFERENCES_UPDATE: "Failed to update preferences",

  // Workflow
  WORKFLOW_LOAD: "Failed to load workflow",
  WORKFLOW_UPDATE: "Failed to update workflow",

  // Workload
  WORKLOAD_LOAD: "Failed to load workload",

  // Reports
  REPORTS_LOAD: "Failed to load report",
} as const;
