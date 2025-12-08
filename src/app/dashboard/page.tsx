import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import Link from "next/link";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { asc } from "drizzle-orm";
import HeaderActions from "@/components/HeaderActions";

export default async function DashboardPage() {
  const user = await getServerUser();
  if (!user) redirect("/login");

  const devBypass = process.env.DEV_MODE === "true" || !process.env.DATABASE_URL;

  let firstBoard: { id: string; name: string } | undefined;
  if (!devBypass) {
    firstBoard = (await db.select({ id: boards.id, name: boards.name }).from(boards).orderBy(asc(boards.createdAt)).limit(1))[0];
  }

  return (
    <main className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Dashboard</h1>
        <HeaderActions userEmail={user.email ?? ""} />
      </div>
      <div>
        {devBypass ? (
          <Link href="/board/dev" className="underline">Open “Demo Board”</Link>
        ) : firstBoard ? (
          <Link href={`/board/${firstBoard.id}`} className="underline">Open “{firstBoard.name}” board</Link>
        ) : (
          <span className="text-muted-foreground">No boards yet</span>
        )}
      </div>
    </main>
  );
}
