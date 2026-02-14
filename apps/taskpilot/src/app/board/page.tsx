import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { boards } from "@/db/schema";
import { asc } from "drizzle-orm";

/**
 * Board index page - redirects to the first available board
 * If no boards exist, redirects to dashboard
 */
export default async function BoardIndexPage() {
  const user = await getServerUser();
  if (!user) redirect("/login");

  // Get the first board ordered by creation date
  const firstBoard = await db
    .select({ id: boards.id })
    .from(boards)
    .orderBy(asc(boards.createdAt))
    .limit(1)
    .then((rows) => rows[0]);

  if (firstBoard) {
    redirect(`/board/${firstBoard.id}`);
  }

  // No boards exist, redirect to dashboard
  redirect("/dashboard");
}

