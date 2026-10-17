/**
 * Emit a sample notification through the notification service (SDK).
 */
import { resolve } from "node:path";
import * as dotenv from "dotenv";
dotenv.config({ path: resolve(__dirname, "../.env.local") });

async function main() {
  const { eq } = await import("drizzle-orm");
  const { db } = await import("../src/data/store");
  const { profiles, pushSubscriptions } = await import("../src/db/schema");
  const { createNotifications } = await import("../src/lib/notifications/create");
  const { __resetNotificationClientForTests } = await import(
    "../src/lib/notifications/client"
  );

  __resetNotificationClientForTests();

  const subs = await db.select().from(pushSubscriptions).limit(5);
  if (subs.length === 0) {
    console.error(
      "No push_subscriptions. Enable browser notifications, then re-run."
    );
    process.exit(1);
  }

  const userId = subs[0]!.userId;
  const [profile] = await db
    .select({ email: profiles.email })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  await createNotifications([
    {
      recipientUserId: userId,
      type: "task_created",
      title: "Sample notification",
      body: null,
      recipientKind: "member",
      meta: { href: "/dashboard" },
      entityType: "task",
    },
  ]);

  console.log("Emitted sample via SDK to", profile?.email ?? userId);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
