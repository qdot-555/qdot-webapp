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
};

export type TaskDTO = {
  id: string;
  title: string;
  description?: string | null;
  columnId: string;
  position?: number;
  priority?: "low" | "medium" | "high" | "urgent";
  assignees?: TaskAssigneeDTO[];
  customers?: { id: string; customerName: string; phoneNumber?: string | null }[];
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
  loggedMinutes?: number;
  worklogCount?: number;
  conversationMessageCount?: number;
};

export type TaskSheetTab = "overview" | "time" | "activity";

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
  editedByUserId: string;
  createdAt: string;
  editorDisplayName: string | null;
  editorAvatarUrl: string | null;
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
