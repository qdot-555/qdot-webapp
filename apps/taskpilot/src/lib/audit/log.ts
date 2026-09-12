import { db } from "@/data/store";
import { auditLog } from "@/db/schema";

export interface LogAuditEventParams {
  orgId?: string | null;
  workspaceId?: string | null;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  meta?: Record<string, unknown> | null;
}

/**
 * Persists an event to the audit_log table.
 * Swallows errors to prevent non-critical audit log failures from breaking primary user flows.
 */
export async function logAuditEvent(params: LogAuditEventParams): Promise<void> {
  try {
    if (!params.actorUserId || !params.entityId || !params.action || !params.entityType) {
      return;
    }

    await db.insert(auditLog).values({
      orgId: params.orgId ?? null,
      workspaceId: params.workspaceId ?? null,
      actorUserId: params.actorUserId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      meta: params.meta ?? null,
    });
  } catch (err) {
    console.error("[auditLog] Failed to record audit event:", err);
  }
}
