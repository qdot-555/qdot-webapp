import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import Link from "next/link";
import { db } from "@/data/store";
import { boards, profiles } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import HeaderActions from "@/components/HeaderActions";

export default async function DashboardPage() {
  const user = await getServerUser();
  if (!user) redirect("/login");

  // Fetch user profile and first board in parallel
  const normalizedEmail = user.email.toLowerCase().trim();
  const [profileRow, firstBoard] = await Promise.all([
    db.select({ displayName: profiles.displayName }).from(profiles).where(eq(profiles.email, normalizedEmail)).limit(1).then(rows => rows[0]),
    db.select({ id: boards.id, name: boards.name }).from(boards).orderBy(asc(boards.createdAt)).limit(1).then(rows => rows[0]),
  ]);

  const displayName = profileRow?.displayName || user.email;

  return (
    <main className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Dashboard</h1>
        <HeaderActions userName={displayName} userEmail={user.email} />
      </div>
      <div>
        {firstBoard ? (
          <Link href={`/board/${firstBoard.id}`} className="underline">Open &quot;{firstBoard.name}&quot; board</Link>
        ) : (
          <span className="text-muted-foreground">No boards yet</span>
        )}
      </div>
    </main>
  );
}
