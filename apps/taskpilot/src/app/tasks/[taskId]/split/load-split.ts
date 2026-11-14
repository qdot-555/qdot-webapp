import { db } from "@/data/store";
import type { UserContext } from "@/lib/auth";
import type { CollaborationSplitViewProps } from "@/components/collaborators/CollaborationSplitView";
import { listCollaborations, resolveCollaborationRole } from "@/lib/tasks/collaboration-queries";
import { delegatedBoardTaskHref } from "@/lib/tasks/collaboration-links";
import { loadTaskDetailView } from "../load-task-detail";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CollaborationSplitData = CollaborationSplitViewProps;

/**
 * The collaboration split view of `taskId`: the task, and the collaboration `withId` its viewer's
 * organization started from it (null when that is not one of them). Each side loads with its
 * own access rule. `{ denied }` when the task itself cannot be opened.
 */
export async function loadCollaborationSplit(
  ctx: UserContext,
  taskId: string,
  withId: string | null
): Promise<{ kind: "ok"; data: CollaborationSplitData } | { kind: "denied"; reason: "not_found" | "no_access" }> {
  if (!UUID_RE.test(taskId)) return { kind: "denied", reason: "not_found" };
  const original = await loadTaskDetailView(ctx, taskId);
  if (original.kind === "denied") return { kind: "denied", reason: original.reason };

  const orgId = ctx.activeWorkspace?.orgId ?? null;
  const collaborations = orgId ? await listCollaborations(db, { taskId, viewerOrgId: orgId }) : [];
  const chosen = collaborations.find((c) => c.subtaskId === withId) ?? null;
  const chosenView = chosen ? await loadTaskDetailView(ctx, chosen.subtaskId) : null;
  // Owners and admins of the organization that started them act on its collaborations.
  const canManage = (await resolveCollaborationRole(db, { taskId, userId: ctx.id, activeOrgId: orgId })) !== null;
  const toSplit = (c: (typeof collaborations)[number]) => ({
    subtaskId: c.subtaskId,
    delegationId: c.delegationId,
    partnerOrgName: c.partnerOrgName,
    status: c.status,
    waitingNote: c.waitingNote,
    endedReason: c.endedReason,
    columnName: c.columnName,
  });

  return {
    kind: "ok",
    data: {
      taskId,
      original: original.props,
      originalLabel: original.delegate ? `From ${original.props.delegatingOrgName ?? "your partner"}` : "Original",
      originalHref: original.delegate
        ? delegatedBoardTaskHref(original.boardId, taskId)
        : `/board/${original.boardId}?task=${encodeURIComponent(taskId)}`,
      collaborations: collaborations.map(toSplit),
      canManage,
      selected:
        chosen && chosenView?.kind === "ok"
          ? {
              collaboration: toSplit(chosen),
              // Its board is named after the task: say whose collaboration it is instead.
              props: { ...chosenView.props, boardName: `Collaboration · ${chosen.partnerOrgName ?? "partner"}` },
            }
          : null,
    },
  };
}
