import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { asc } from "drizzle-orm";

export default async function DashboardPage() {
  const user = await getServerUser();
  if (!user) {
    redirect("/login");
  }

  const firstBoard = (await db.select().from(boards).orderBy(asc(boards.createdAt)).limit(1))[0];

  return (
    <main className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Dashboard</h1>
        <form action="/logout" method="post">
          <Button type="submit" variant="outline">Logout</Button>
        </form>
      </div>
      <div className="text-sm text-muted-foreground">
        Welcome, {user.email}
      </div>
      <div>
        {firstBoard ? (
          <Link href={`/board/${firstBoard.id}`} className="underline">
            Open “{firstBoard.name}” board
          </Link>
        ) : (
          <span className="text-muted-foreground">No boards yet</span>
        )}
      </div>
    </main>
  );
}

