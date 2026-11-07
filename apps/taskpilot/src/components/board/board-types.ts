import type { CollaborationCardSummary } from "@/lib/tasks/collaboration-card-label";

/**
 * Shared types for board and task components.
 */

export type ColumnDTO = {
  id: string;
  name: string;
  position?: number;
  columnKind?: string;
  /** Show quick-add footer in this column when board allows task creation (default true). */
  quickAddEnabled?: boolean;
};

export type TaskAssigneeDTO = {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
  isUpstreamLocked?: boolean;
  sourceOrgId?: string | null;
  sourceOrgName?: string | null;
};

export type TaskCollaboratorDTO = {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  notes?: string | null;
  isPending?: boolean;
};

export type CollaboratorOption = {
  userId: string;
  displayName: string | null;
  email: string | null;
  avatarUrl?: string | null;
  phoneNumber?: string | null;
  isPending?: boolean;
};

export type DelegationStatus = "on_hold" | "pending" | "active" | "declined" | "revoked";

export type TaskDelegationDTO = {
  id: string;
  taskId: string;
  parentDelegationId: string | null;
  delegatedByOrgId: string;
  delegatedByOrgName?: string | null;
  delegatedToOrgId: string;
  delegatedToOrgName?: string | null;
  delegatedByUserId: string;
  status: DelegationStatus;
  notes?: string | null;
  /** Collaborations: "waiting on …" the delegating organization shows its partner. */
  waitingNote?: string | null;
  createdAt: string;
  updatedAt: string;
  revokedAt?: string | null;
};

export type DelegationRelationshipContext = {
  relationship:
    | "OWNER"
    | "DIRECT_DELEGATE"
    | "DOWNSTREAM_DELEGATE"
    | "PENDING_DELEGATE"
    | "DECLINED_DELEGATE"
    | "REVOKED_DELEGATE"
    | "UNRELATED_ORGANIZATION";
  callerOrgId: string | null;
  canDelegate: boolean;
  canTerminate: boolean;
  candidateOrgs: Array<{ id: string; name: string }>;
  /** The task is a collaboration task, shared by exactly two organizations. */
  isCollaborationTask: boolean;
};

export type TaskCustomerDTO = {
  id: string;
  customerName: string;
  companyName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  gstin?: string | null;
};

export type TaskDTO = {
  id: string;
  title: string;
  description?: string | null;
  columnId: string;
  position?: number;
  priority?: "low" | "medium" | "high" | "urgent";
  assignees?: TaskAssigneeDTO[];
  collaborators?: TaskCollaboratorDTO[];
  customers?: TaskCustomerDTO[];
  dueDate?: string | null;
  recurrenceType?: string | null;
  recurrenceConfig?: Record<string, unknown> | null;
  recurrenceTemplateId?: string | null;
  /** ISO timestamps for board sorting */
  createdAt?: string | null;
  updatedAt?: string | null;
  completedAt?: string | null;
  originalEstimateMinutes?: number | null;
  remainingEstimateMinutes?: number | null;
  delegatedFromOrgName?: string | null;
  delegatedFromWorkspaceName?: string | null;
  isDelegated?: boolean;
  delegations?: TaskDelegationDTO[];
  delegationRelationship?: string | null;
  delegationLabel?: string | null;
  loggedMinutes?: number;
  worklogCount?: number;
  conversationMessageCount?: number;
  isEscalated?: boolean;
  isEscalationRecipient?: boolean;
  escalationUrgency?: string | null;
  escalationCount?: number;
  /** The collaborations the viewer's organization started from this task (card chip). */
  collaborationSummary?: CollaborationCardSummary | null;
};

export type TaskSheetTab = "overview" | "time" | "activity" | "escalate";

export type TaskEscalationDTO = {
  id: string;
  taskId: string;
  urgencyLevel: string;
  message: string | null;
  recipientEmail: string;
  recipientName: string;
  recipientAvatarUrl?: string | null;
  escalatorName: string;
  escalatorAvatarUrl?: string | null;
  createdAt: string;
};

export type Member = { userId: string; displayName: string; avatarUrl: string | null };

export type DelegationRelatedChangeValue = { from: string | null; to: string | null };

export type DelegationAttachmentEntry = {
  id: string;
  fileName: string;
  downloadUrl: string;
  contentType?: string | null;
  sizeBytes?: number;
  storageProvider?: string;
  externalUrl?: string | null;
};

export type DelegationPerson = {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
};

export type DelegationEntry = {
  id: string;
  fromAssignees: DelegationPerson[];
  toAssignees: DelegationPerson[];
  delegatedByUserId: string;
  createdAt: string;
  byDisplayName: string | null;
  byAvatarUrl: string | null;
  reason: string | null;
  relatedChanges: Record<string, DelegationRelatedChangeValue> | null;
  attachments: DelegationAttachmentEntry[];
};

export type DescriptionHistoryAttachmentEntry = {
  id: string;
  fileName: string;
  downloadUrl: string;
  contentType?: string | null;
  sizeBytes?: number;
  storageProvider?: string;
  externalUrl?: string | null;
};

export type DescriptionHistoryEntry = {
  id: string;
  taskId: string;
  /** Null when the editor is outside the viewer's organization. */
  editedByUserId: string | null;
  createdAt: string;
  editorDisplayName: string | null;
  editorAvatarUrl: string | null;
  /** Edited by someone outside the viewer's organization (identity withheld). */
  editorIsExternal?: boolean;
  previousText: string | null;
  nextText: string | null;
  attachments: DescriptionHistoryAttachmentEntry[];
};

export type TaskTimeSummary = {
  originalEstimateMinutes: number | null;
  remainingEstimateMinutes: number | null;
  loggedMinutes: number;
  worklogCount: number;
};

export type TaskWorklogEntry = {
  id: string;
  taskId: string;
  authorUserId: string;
  authorDisplayName: string | null;
  authorAvatarUrl: string | null;
  startedAt: string;
  minutesSpent: number;
  description: string | null;
  createdAt: string;
  updatedAt: string;
};
