import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";

/**
 * Root page - serves as the entry point for the application.
 * Redirects authenticated users to dashboard, otherwise redirects to login.
 */
export default async function Home() {
  const user = await getServerUser();

  if (user) {
    // Authenticated users go to dashboard
    redirect("/dashboard");
  }

  // Unauthenticated users go to login
  redirect("/login");
}
