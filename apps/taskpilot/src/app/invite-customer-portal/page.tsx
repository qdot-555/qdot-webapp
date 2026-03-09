import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { customers, customerPortalInvites } from "@/db/schema";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LayoutGrid, UserPlus, LogIn } from "lucide-react";

export default async function InviteCustomerPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const user = await getServerUser();
  const { token } = await searchParams;

  if (!token) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4">
        <p className="text-muted-foreground">Invalid or missing invitation link.</p>
        <Link href="/dashboard">
          <Button variant="link" className="mt-2">
            Go to Dashboard
          </Button>
        </Link>
      </div>
    );
  }

  const [invite] = await db
    .select({
      id: customerPortalInvites.id,
      customerId: customerPortalInvites.customerId,
      expiresAt: customerPortalInvites.expiresAt,
      usedAt: customerPortalInvites.usedAt,
    })
    .from(customerPortalInvites)
    .where(eq(customerPortalInvites.token, token))
    .limit(1);

  if (!invite) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4">
        <p className="text-muted-foreground">
          This invitation is invalid or has expired.
        </p>
        <Link href="/dashboard">
          <Button variant="link" className="mt-2">
            Go to Dashboard
          </Button>
        </Link>
      </div>
    );
  }

  // usedAt is only set when we successfully link the customer - never on first visit
  const expiresAt = invite.expiresAt instanceof Date ? invite.expiresAt : new Date(invite.expiresAt as string);
  const isExpired = new Date() > expiresAt;

  if (invite.usedAt || isExpired) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4">
        <p className="text-muted-foreground">
          This invitation is invalid or has expired.
        </p>
        <Link href="/dashboard">
          <Button variant="link" className="mt-2">
            Go to Dashboard
          </Button>
        </Link>
      </div>
    );
  }

  const [customer] = await db
    .select({ id: customers.id, userId: customers.userId, customerName: customers.customerName, email: customers.email })
    .from(customers)
    .where(eq(customers.id, invite.customerId))
    .limit(1);

  if (!customer) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4">
        <p className="text-muted-foreground">Customer not found.</p>
        <Link href="/dashboard">
          <Button variant="link" className="mt-2">
            Go to Dashboard
          </Button>
        </Link>
      </div>
    );
  }

  if (customer.userId) {
    redirect("/portal");
  }

  // User not logged in: show landing page with Create account / Sign in options
  if (!user?.id) {
    const redirectUrl = `/invite-customer-portal?token=${encodeURIComponent(token)}`;
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-muted/30">
        <div className="w-full max-w-md rounded-xl border bg-background p-8 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <LayoutGrid className="h-8 w-8 text-primary" />
            <span className="text-xl font-semibold">TaskPilot</span>
          </div>
          <h1 className="text-lg font-semibold mb-2">You&apos;re invited to the Customer Portal</h1>
          <p className="text-muted-foreground text-sm mb-6">
            Hi {customer.customerName}, you&apos;ve been invited to view your tasks. Create an account with your email{" "}
            <span className="font-medium text-foreground">{customer.email}</span> to get started.
          </p>
          <div className="space-y-3">
            <Link href={`/signup?redirect=${encodeURIComponent(redirectUrl)}&email=${encodeURIComponent(customer.email)}`} className="block">
              <Button className="w-full" size="lg">
                <UserPlus className="mr-2 h-4 w-4" />
                Create account
              </Button>
            </Link>
            <Link href={`/login?redirect=${encodeURIComponent(redirectUrl)}`} className="block">
              <Button variant="outline" className="w-full" size="lg">
                <LogIn className="mr-2 h-4 w-4" />
                Already have an account? Sign in
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  await db
    .update(customers)
    .set({ userId: user.id, updatedAt: new Date() })
    .where(eq(customers.id, invite.customerId));

  await db
    .update(customerPortalInvites)
    .set({ usedAt: new Date() })
    .where(eq(customerPortalInvites.id, invite.id));

  redirect("/portal");
}
