/**
 * One-off: insert a sample notification and dispatch Web Push
 * to the first stored push subscription.
 */
import { resolve } from "node:path";
import * as dotenv from "dotenv";
dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const { eq } = await import("drizzle-orm");
  const { db } = await import("../src/data/store");
  const { notifications, profiles, pushSubscriptions } = await import(
    "../src/db/schema"
  );
  const { dispatchWebPush } = await import("../src/lib/push/send");

  const subs = await db.select().from(pushSubscriptions).limit(5);
  console.log("subscriptions:", subs.length);
  if (subs.length === 0) {
    // Fall back: notify most recently active profile so the in-app bell updates,
    // and tell the user to enable push first.
    const [profile] = await db
      .select({
        userId: profiles.userId,
        email: profiles.email,
        displayName: profiles.displayName,
      })
      .from(profiles)
      .limit(1);
    if (!profile?.userId) {
      console.error("No profiles found.");
      process.exit(1);
    }
    const [row] = await db
      .insert(notifications)
      .values({
        recipientUserId: profile.userId,
        type: "task_created",
        title: "Sample notification",
        body: null,
        meta: { href: "/dashboard" },
        entityType: "task",
      })
      .returning({ id: notifications.id });
    console.error(
      "No push_subscriptions yet — inserted in-app notification only:",
      row?.id,
      "for",
      profile.email ?? profile.displayName
    );
    console.error(
      "Enable browser notifications in Settings → Notifications, then re-run."
    );
    process.exit(2);
  }

  const userId = subs[0]!.userId;
  const [profile] = await db
    .select({ displayName: profiles.displayName, email: profiles.email })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  console.log(
    "target user:",
    userId,
    profile?.email ?? profile?.displayName ?? ""
  );

  const [row] = await db
    .insert(notifications)
    .values({
      recipientUserId: userId,
      type: "task_created",
      title: "Sample notification",
      body: null,
      meta: { href: "/dashboard" },
      entityType: "task",
    })
    .returning({
      id: notifications.id,
      recipientUserId: notifications.recipientUserId,
      type: notifications.type,
      title: notifications.title,
      body: notifications.body,
      entityType: notifications.entityType,
      entityId: notifications.entityId,
      meta: notifications.meta,
    });

  if (!row) {
    console.error("Failed to insert notification");
    process.exit(1);
  }

  await dispatchWebPush([{ ...row, recipientKind: "member" }]);
  console.log("Dispatched sample push for notification", row.id);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
