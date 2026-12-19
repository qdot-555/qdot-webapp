/**
 * Centralized API route paths to avoid typos and simplify refactors.
 */

export const API = {
  BILLING_DOCUMENTS: "/api/billing/documents",
  BILLING_DOCUMENT: (id: string) => `/api/billing/documents/${id}`,
  BILLING_DOCUMENT_ACTIONS: (id: string) => `/api/billing/documents/${id}/actions`,
  BILLING_DOCUMENT_CONVERT: (id: string) => `/api/billing/documents/${id}/convert`,
  BILLING_DOCUMENT_DUPLICATE: (id: string) => `/api/billing/documents/${id}/duplicate`,
  BILLING_DOCUMENT_DATE: (id: string) => `/api/billing/documents/${id}/date`,
  BILLING_DOCUMENT_PAYMENTS: (id: string) => `/api/billing/documents/${id}/payments`,
  BILLING_DOCUMENT_PDF: (id: string, copies: string[] = []) =>
    `/api/billing/documents/${id}/pdf${copies.length > 0 ? `?copies=${copies.join(",")}` : ""}`,
  BILLING_DOCUMENT_EXPORT: (id: string, format: string, kind?: string) =>
    `/api/billing/documents/${id}/export?format=${encodeURIComponent(format)}${kind ? `&kind=${encodeURIComponent(kind)}` : ""}`,
  /** The list as a register, under the list's own filters. */
  BILLING_DOCUMENTS_REPORT: (q: Record<string, string>, format: "excel" | "pdf") =>
    `/api/billing/documents/report?${new URLSearchParams({ ...q, format }).toString()}`,
  BILLING_DOCUMENTS_BULK_PDF: "/api/billing/documents/bulk-pdf",
  BILLING_PAYMENTS: "/api/billing/payments",
  BILLING_PAYMENT: (id: string) => `/api/billing/payments/${id}`,
  BILLING_TDS: (q?: { period: string; gstin?: string; format?: "summary" | "excel" }) =>
    q
      ? `/api/billing/tds?${new URLSearchParams({ period: q.period, ...(q.gstin ? { gstin: q.gstin } : {}), ...(q.format ? { format: q.format } : {}) }).toString()}`
      : "/api/billing/tds",
  BILLING_TDS_ITEM: (id: string) => `/api/billing/tds/${id}`,
  VENDORS: (q: string) => `/api/vendors?${new URLSearchParams({ q }).toString()}`,
  BILLING_SUMMARY: "/api/billing/summary",
  BILLING_PURCHASES: (q?: Record<string, string>) =>
    `/api/billing/purchases${q && Object.keys(q).length ? `?${new URLSearchParams(q).toString()}` : ""}`,
  BILLING_PURCHASE: (id: string) => `/api/billing/purchases/${id}`,
  BILLING_GSTR2B: "/api/billing/purchases/gstr2b",
  BILLING_GSTR2B_IMPORT: "/api/billing/purchases/gstr2b/import",
  BILLING_PURCHASE_PAYMENTS: (id: string) => `/api/billing/purchases/${id}/payments`,
  BILLING_PURCHASE_PAYMENT: (id: string, paymentId: string) => `/api/billing/purchases/${id}/payments/${paymentId}`,
  BILLING_GSTR3B_FILE: (q: { period: string; months: 1 | 3; gstin: string }, format: "excel" | "pdf") =>
    `/api/billing/gst-returns/gstr3b?${new URLSearchParams({ period: q.period, months: String(q.months), gstin: q.gstin, format }).toString()}`,
  BILLING_GSTR1: (q: { period: string; months: 1 | 3; gstin?: string; format?: "summary" | "zip" | "json" | "excel" }) =>
    `/api/billing/gst-returns/gstr1?${new URLSearchParams({
      period: q.period,
      months: String(q.months),
      format: q.format ?? "summary",
      ...(q.gstin ? { gstin: q.gstin } : {}),
    }).toString()}`,
  BILLING_SETTINGS: "/api/billing/settings",
  BILLING_ITEMS: "/api/billing/items",
  BILLING_SERIES: "/api/billing/series",
  BILLING_GST_ANSWER: "/api/billing/gst-answer",
  BILLING_EXCHANGE_RATE: "/api/billing/exchange-rate",
  MARKETPLACE_ORDERS: "/api/marketplace/orders",
  MARKETPLACE_ORDER: (orderId: string) => `/api/marketplace/orders/${encodeURIComponent(orderId)}`,
  MARKETPLACE_ORDER_INVOICE: (orderId: string) => `/api/marketplace/orders/${encodeURIComponent(orderId)}/invoice`,
  CATALOGUE_ITEMS: "/api/catalogue/entries",
  CATALOGUE_ITEMS_BATCH: "/api/catalogue/entries/batch",
  CATALOGUE_COLLECTIONS: "/api/catalogue/collections",
  CATALOGUE_COLLECTIONS_BATCH: "/api/catalogue/collections/batch",
  PROFILE: "/api/profile",
  PROFILE_MEDIA: "/api/profile/media",
  PROFILE_IDENTITY_VERIFICATION_START: "/api/profile/identity-verification/start",
  INTEGRATIONS_STORAGE: "/api/integrations/storage",
  INTEGRATIONS_STORAGE_GOOGLE_AUTHORIZE: "/api/integrations/storage/google/authorize",
  INTEGRATIONS_STORAGE_FOLDER: "/api/integrations/storage/folder",
  INTEGRATIONS_STORAGE_TEST: "/api/integrations/storage/test",
  INTEGRATIONS_STORAGE_DISCONNECT: "/api/integrations/storage/disconnect",
  COMPANY_PROFILE: "/api/company-profile",
  COMPANY_PROFILE_IDENTITY_VERIFICATION_START:
    "/api/company-profile/identity-verification/start",
  COMPANY_PROFILE_PAN_VERIFICATION_START:
    "/api/company-profile/pan-verification/start",
  COMPANY_FEATURES: "/api/company-profile/features",
  COMPANY_STATUTORY: "/api/company-profile/statutory",
  COMPANY_GST_REGISTRATIONS: "/api/company-profile/gst-registrations",
  COMPANY_GST_REGISTRATION: (id: string) =>
    `/api/company-profile/gst-registrations/${id}`,
  COMPANY_PRICE_LEVELS: "/api/company-profile/price-levels",
  COMPANY_PRICE_LEVEL: (id: string) => `/api/company-profile/price-levels/${id}`,
  BOARDS: "/api/boards",
  BOARD: (id: string) => `/api/boards/${id}`,
  BOARD_CLONE: (boardId: string) => `/api/boards/${boardId}/clone`,
  BOARD_WORKFLOW: (boardId: string) => `/api/boards/${boardId}/workflow`,
  TASKS: (boardId: string) => `/api/boards/${boardId}/tasks`,
  TASK: (taskId: string) => `/api/tasks/${taskId}`,
  TASK_RELOCATE: (taskId: string) => `/api/tasks/${taskId}/relocate`,
  TASK_CLONE: (taskId: string) => `/api/tasks/${taskId}/clone`,
  TASK_ESCALATE: (taskId: string) => `/api/tasks/${taskId}/escalate`,
  TASK_DELEGATION_HISTORY: (taskId: string) => `/api/tasks/${taskId}/delegation-history`,
  TASK_DELEGATION_UPLOAD: (taskId: string) => `/api/tasks/${taskId}/delegation-upload`,
  TASK_DELEGATION_ATTACHMENT: (taskId: string, attachmentId: string) =>
    `/api/tasks/${taskId}/delegation-attachments/${attachmentId}`,
  TASK_DESCRIPTION_HISTORY: (taskId: string) => `/api/tasks/${taskId}/description-history`,
  TASK_DESCRIPTION_UPLOAD: (taskId: string) => `/api/tasks/${taskId}/description-upload`,
  TASK_DESCRIPTION_ATTACHMENT: (taskId: string, attachmentId: string) =>
    `/api/tasks/${taskId}/description-attachments/${attachmentId}`,
  TASK_WORKLOGS: (taskId: string) => `/api/tasks/${taskId}/worklogs`,
  TASK_WORKLOG: (taskId: string, worklogId: string) => `/api/tasks/${taskId}/worklogs/${worklogId}`,
  TASK_CONVERSATION_MESSAGES: (taskId: string) =>
    `/api/tasks/${taskId}/conversation/messages`,
  TASK_CONVERSATION_MESSAGE: (taskId: string, messageId: string) =>
    `/api/tasks/${taskId}/conversation/messages/${messageId}`,
  TASK_CONVERSATION_MESSAGE_HISTORY: (taskId: string, messageId: string) =>
    `/api/tasks/${taskId}/conversation/messages/${messageId}/history`,
  TASK_CONVERSATION_UPLOAD: (taskId: string) => `/api/tasks/${taskId}/conversation/upload`,
  TASK_CONVERSATION_ATTACHMENT: (taskId: string, attachmentId: string) =>
    `/api/tasks/${taskId}/conversation/attachments/${attachmentId}`,
  WORKSPACES: "/api/workspaces",
  WORKSPACE_SWITCH: (workspaceId: string) => `/api/workspaces/${workspaceId}/switch`,
  WORKSPACE_MEMBERS: (workspaceId: string) => `/api/workspaces/${workspaceId}/members`,
  WORKSPACE_WORKLOAD: (workspaceId: string) => `/api/workspaces/${workspaceId}/workload`,
  WORKSPACE_WORKLOAD_DRILLDOWN: (workspaceId: string) => `/api/workspaces/${workspaceId}/workload/drilldown`,
  ORGANIZATIONS: "/api/organizations",
  ORGANIZATION: (orgId: string) => `/api/organizations/${orgId}`,
  ORG_BRANCHES: (orgId: string) => `/api/organizations/${orgId}/branches`,
  ORG_BRANCH: (orgId: string, branchId: string) => `/api/organizations/${orgId}/branches/${branchId}`,
  ORG_BRANCHES_REORDER: (orgId: string) => `/api/organizations/${orgId}/branches/reorder`,
  ORG_MEMBERS: (orgId: string) => `/api/organizations/${orgId}/members`,
  ORG_MEMBERS_BULK: (orgId: string) => `/api/organizations/${orgId}/members/bulk`,
  ORG_MEMBER: (orgId: string, memberId: string) => `/api/organizations/${orgId}/members/${memberId}`,
  ORG_MEMBER_BRANCHES: (orgId: string, memberId: string) =>
    `/api/organizations/${orgId}/members/${memberId}/branches`,
  ORG_INVITATIONS: (orgId: string) => `/api/organizations/${orgId}/invitations`,
  ORG_INVITATION: (orgId: string, invitationId: string) =>
    `/api/organizations/${orgId}/invitations/${invitationId}`,
  ORG_REPORT_TASKS: (orgId: string) => `/api/org/${orgId}/reports/tasks`,
  ORG_REPORT_WORKLOG: (orgId: string) => `/api/org/${orgId}/reports/worklog`,
  ORG_REPORT_PRODUCTIVITY: (orgId: string) => `/api/org/${orgId}/reports/productivity`,
  ORG_REPORT_AUDIT: (orgId: string) => `/api/org/${orgId}/reports/audit`,
  ORG_REPORT_CUSTOMERS: (orgId: string) => `/api/org/${orgId}/reports/customers`,
  ORG_REPORT_MEMBERS: (orgId: string) => `/api/org/${orgId}/reports/members`,
  ORG_FILES_CUSTOMERS: (orgId: string) => `/api/org/${orgId}/files/customers`,
  ORG_FILES_CUSTOMER_FYS: (orgId: string, customerId: string) =>
    `/api/org/${orgId}/files/customers/${customerId}/fys`,
  ORG_FILES_CUSTOMER_FY: (orgId: string, customerId: string, fyKey: string) =>
    `/api/org/${orgId}/files/customers/${customerId}/fy/${fyKey}`,
  ORG_FILES_SEARCH: (orgId: string) => `/api/org/${orgId}/files/search`,
  ORG_FILES_FOLDER_LINK: (orgId: string) => `/api/org/${orgId}/files/folder-link`,
  ORG_FILES_TASK_BROWSE_TARGET: (orgId: string) =>
    `/api/org/${orgId}/files/task-browse-target`,
  ORG_FILES_BACKFILL: (orgId: string) => `/api/org/${orgId}/files/backfill`,
  INVITATIONS: "/api/invitations",
  INVITATION: (token: string) => `/api/invitations/${token}`,
  INVITATION_ACCEPT: (token: string) => `/api/invitations/${token}/accept`,
  CREDENTIALS: "/api/credentials",
  CREDENTIAL: (credentialId: string) => `/api/credentials/${credentialId}`,
  CREDENTIALS_BULK: "/api/credentials/bulk",
  CREDENTIAL_COLUMNS: "/api/credentials/columns",
  CREDENTIAL_COLUMN: (columnId: string) => `/api/credentials/columns/${columnId}`,
  COLUMNS: (boardId: string) => `/api/boards/${boardId}/columns`,
  COLUMN: (boardId: string, columnId: string) => `/api/boards/${boardId}/columns/${columnId}`,
  CUSTOMERS: "/api/customers",
  CUSTOMER: (customerId: string) => `/api/customers/${customerId}`,
  CUSTOMER_RESTORE: (customerId: string) => `/api/customers/${customerId}/restore`,
  CUSTOMER_TASKS: (customerId: string) => `/api/customers/${customerId}/tasks`,
  SEARCH: (params: { q: string; types?: string; limit?: number }) => {
    const sp = new URLSearchParams({ q: params.q });
    if (params.types) sp.set("types", params.types);
    if (params.limit != null) sp.set("limit", String(params.limit));
    return `/api/search?${sp.toString()}`;
  },
  MENTION_SEARCH: (params: { taskId: string; q?: string; types?: string; limit?: number; audience?: string | null }) => {
    const sp = new URLSearchParams({ taskId: params.taskId });
    if (params.audience) sp.set("audience", params.audience);
    if (params.q) sp.set("q", params.q);
    if (params.types) sp.set("types", params.types);
    if (params.limit != null) sp.set("limit", String(params.limit));
    return `/api/mentions/search?${sp.toString()}`;
  },
  AUTH_PASSWORD_LOGIN: "/api/auth/password-login",
  FORGOT_PASSWORD: "/api/auth/forgot-password",
  NOTIFICATIONS: "/api/notifications",
  NOTIFICATIONS_MARK_READ: "/api/notifications/mark-read",
  NOTIFICATIONS_UNARCHIVE: "/api/notifications/unarchive",
  PUSH_VAPID_PUBLIC_KEY: "/api/push/vapid-public-key",
  PUSH_SUBSCRIBE: "/api/push/subscribe",
  USER_PREFERENCES: "/api/user-preferences",
  PREFERENCES: "/api/preferences",
  PORTAL_BOARDS: "/api/portal/boards",
} as const;
