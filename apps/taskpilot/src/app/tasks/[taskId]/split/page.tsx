import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth";
import BoardAccessDenied from "@/components/access/BoardAccessDenied";
import { CollaborationSplitView } from "@/components/collaborators/CollaborationSplitView";
import { loadCollaborationSplit } from "./load-split";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

/**
 * /tasks/:taskId/split?with=:collaborationTaskId — the collaboration split view as a page of its
 * own (the task's full window). On a board the same view opens over the board instead
 * (?task=&with=). Each column is loaded with that task's own access rule; a collaboration that
 * is not this organization's (or not this task's) is never shown.
 */
export default async function CollaborationSplitPage({
  params,
  searchParams,
}: {
  params: Promise<{ taskId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");
  if (!ctx.activeWorkspace) redirect("/dashboard");

  const { taskId } = await params;
  const sp = await searchParams;
  const split = await loadCollaborationSplit(ctx, taskId, first(sp.with));
  if (split.kind === "denied") return <BoardAccessDenied reason={split.reason} resource="task" />;
  // Opened from a partnership board: Back returns there (only our own board pages, never a URL).
  const back = first(sp.back);
  const returnTo = back && /^\/collaborations\/board\/[0-9a-f-]{36}$/i.test(back) ? back : null;
  return <CollaborationSplitView {...split.data} originalHref={returnTo ?? split.data.originalHref} returnTo={returnTo} />;
}
