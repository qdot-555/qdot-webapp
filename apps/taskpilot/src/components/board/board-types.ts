/**
 * Shared types for board and task components.
 */

export type ColumnDTO = { id: string; name: string; position?: number };

export type TaskDTO = {
  id: string;
  title: string;
  description?: string | null;
  columnId: string;
  position?: number;
  priority?: "low" | "medium" | "high" | "urgent";
  assigneeUserId?: string | null;
  customerId?: string | null;
  dueDate?: string | null;
  assigneeDisplayName?: string | null;
  assigneeAvatarUrl?: string | null;
  recurrenceType?: string | null;
  recurrenceConfig?: Record<string, unknown> | null;
  recurrenceTemplateId?: string | null;
};

export type Member = { userId: string; displayName: string; avatarUrl: string | null };

export type DelegationEntry = {
  id: string;
  fromAssigneeUserId: string | null;
  toAssigneeUserId: string | null;
  delegatedByUserId: string;
  createdAt: string;
  fromDisplayName: string | null;
  fromAvatarUrl: string | null;
  toDisplayName: string | null;
  toAvatarUrl: string | null;
  byDisplayName: string | null;
  byAvatarUrl: string | null;
};
