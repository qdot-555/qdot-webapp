export interface EscalationViewerRow {
  id?: string;
  taskId?: string;
  escalatedByUserId: string;
  recipientUserId: string;
  recipientEmail?: string;
  urgencyLevel?: string;
  message?: string | null;
  status?: string;
  createdAt?: Date | string;
}

/**
 * Strict privacy filter:
 * Escalation message history is strictly confidential and visible ONLY to the sender and recipient of the escalation.
 */
export function filterEscalationsForViewer<T extends EscalationViewerRow>(
  escalations: T[],
  viewerUserId: string
): T[] {
  if (!viewerUserId || !Array.isArray(escalations)) return [];
  return escalations.filter(
    (esc) => esc.escalatedByUserId === viewerUserId || esc.recipientUserId === viewerUserId
  );
}
