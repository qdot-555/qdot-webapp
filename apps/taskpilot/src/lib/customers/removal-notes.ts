import { eq } from "drizzle-orm";
import { db } from "@/data/store";
import { profiles, taskConversationMessages } from "@/db/schema";
import { insertConversationHistory } from "@/lib/conversation/history";
import { prepareRichText } from "@/lib/richtext/sanitize";
import { RICHTEXT_MAX_PLAIN } from "@/lib/richtext/feature";
import type { OpenCustomerTask } from "@/lib/customers/open-tasks";
import { resolveViewerSeat } from "@/lib/conversation/audience";
import { attributionForSeat } from "@/lib/conversation/audience-policy";
import { recordMessageAttribution } from "@/lib/conversation/attribution";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function actorDisplayName(userId: string, fallbackEmail?: string | null): Promise<string> {
  const [profile] = await db
    .select({ displayName: profiles.displayName, email: profiles.email })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  const name = profile?.displayName?.trim() || profile?.email || fallbackEmail?.trim();
  return name || "a team member";
}

export function customerRemovedConversationHtml(args: {
  customerName: string;
  actorName: string;
}): string {
  const prepared = prepareRichText(
    `<p>Customer <strong>${escapeHtml(args.customerName)}</strong> was removed from the account by <strong>${escapeHtml(args.actorName)}</strong>.</p>`,
    { maxPlain: RICHTEXT_MAX_PLAIN.conversation, required: true }
  );
  if (!prepared.ok) {
    return `<p>This customer was removed from the account.</p>`;
  }
  return prepared.html;
}

/** Posts a conversation note on each open task. Failures are logged and skipped. */
export async function postCustomerRemovedNotes(args: {
  openTasks: OpenCustomerTask[];
  authorUserId: string;
  customerName: string;
  actorName: string;
}): Promise<void> {
  if (args.openTasks.length === 0) return;

  const body = customerRemovedConversationHtml({
    customerName: args.customerName,
    actorName: args.actorName,
  });

  for (const task of args.openTasks) {
    try {
      await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(taskConversationMessages)
          .values({
            taskId: task.id,
            authorUserId: args.authorUserId,
            body,
          })
          .returning({ id: taskConversationMessages.id });

        // The note's author is the person removing the customer, from their seat on the task.
        const seat = await resolveViewerSeat(tx, task.id, args.authorUserId);
        await recordMessageAttribution(tx, inserted.id, seat ? attributionForSeat(seat) : null);

        await insertConversationHistory(tx, {
          taskId: task.id,
          messageId: inserted.id,
          editedByUserId: args.authorUserId,
          action: "created",
          previousBody: null,
          nextBody: body,
        });
      });
    } catch (err) {
      console.error("[customers] Failed to post removal note on task", task.id, err);
    }
  }
}
