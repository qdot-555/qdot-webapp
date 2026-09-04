import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getServerUser } from "@/lib/auth";
import { db } from "@/data/store";
import { customers, customerPortalInvites, profiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LayoutGrid, UserPlus, LogIn, Clock, XCircle, AlertCircle } from "lucide-react";
import { InviteShell, InviteStatusIcon } from "@/components/invitations/InviteShell";
import { SwitchAccountButton } from "@/components/invitations/SwitchAccountButton";

function PortalInviteLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <InviteShell className="text-center">
      <div className="flex items-center justify-center gap-2 mb-6">
        <LayoutGrid className="h-8 w-8 text-primary" />
        <span className="text-xl font-semibold">TaskPilot</span>
      </div>
      {children}
    </InviteShell>
  );
}

export default async function InviteCustomerPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const user = await getServerUser();
  const { token } = await searchParams;

  if (!token) {
    return (
      <PortalInviteLayout>
        <InviteStatusIcon
          icon={<XCircle className="h-8 w-8" />}
          tone="danger"
        />
        <h1 className="text-2xl font-bold mb-2">Invalid invitation</h1>
        <p className="text-muted-foreground mb-6">
          This invitation link is missing or incomplete.
        </p>
        <Button asChild>
          <Link href="/login">Go to login</Link>
        </Button>
      </PortalInviteLayout>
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
      <PortalInviteLayout>
        <InviteStatusIcon
          icon={<XCircle className="h-8 w-8" />}
          tone="danger"
        />
        <h1 className="text-2xl font-bold mb-2">Invitation not found</h1>
        <p className="text-muted-foreground mb-6">
          This invitation is invalid or has been removed.
        </p>
        <Button asChild>
          <Link href={user ? "/dashboard" : "/login"}>
            {user ? "Go to dashboard" : "Go to login"}
          </Link>
        </Button>
      </PortalInviteLayout>
    );
  }

  const expiresAt =
    invite.expiresAt instanceof Date
      ? invite.expiresAt
      : new Date(invite.expiresAt as string);
  const isExpired = new Date() > expiresAt;

  if (invite.usedAt) {
    return (
      <PortalInviteLayout>
        <InviteStatusIcon
          icon={<AlertCircle className="h-8 w-8" />}
          tone="muted"
        />
        <h1 className="text-2xl font-bold mb-2">Invitation already used</h1>
        <p className="text-muted-foreground mb-6">
          This portal invitation has already been accepted.
        </p>
        <Button asChild>
          <Link href={user ? "/portal" : "/login"}>
            {user ? "Open portal" : "Go to login"}
          </Link>
        </Button>
      </PortalInviteLayout>
    );
  }

  if (isExpired) {
    return (
      <PortalInviteLayout>
        <InviteStatusIcon icon={<Clock className="h-8 w-8" />} tone="warning" />
        <h1 className="text-2xl font-bold mb-2">Invitation expired</h1>
        <p className="text-muted-foreground mb-6">
          This portal invitation has expired. Ask your contact to send a new one.
        </p>
        <Button asChild>
          <Link href={user ? "/dashboard" : "/login"}>
            {user ? "Go to dashboard" : "Go to login"}
          </Link>
        </Button>
      </PortalInviteLayout>
    );
  }

  const [customer] = await db
    .select({
      id: customers.id,
      userId: customers.userId,
      customerName: customers.customerName,
      email: customers.email,
      removedAt: customers.removedAt,
    })
    .from(customers)
    .where(eq(customers.id, invite.customerId))
    .limit(1);

  if (!customer || customer.removedAt) {
    return (
      <PortalInviteLayout>
        <InviteStatusIcon
          icon={<XCircle className="h-8 w-8" />}
          tone="danger"
        />
        <h1 className="text-2xl font-bold mb-2">Customer not found</h1>
        <p className="text-muted-foreground mb-6">
          The customer linked to this invitation no longer exists.
        </p>
        <Button asChild>
          <Link href="/dashboard">Go to dashboard</Link>
        </Button>
      </PortalInviteLayout>
    );
  }

  if (customer.userId) {
    if (user?.id === customer.userId) {
      redirect("/portal");
    }
    return (
      <PortalInviteLayout>
        <InviteStatusIcon
          icon={<AlertCircle className="h-8 w-8" />}
          tone="muted"
        />
        <h1 className="text-2xl font-bold mb-2">Portal already linked</h1>
        <p className="text-muted-foreground mb-6">
          This customer portal access is already linked to another account.
        </p>
        <Button asChild>
          <Link href={user ? "/dashboard" : "/login"}>
            {user ? "Go to dashboard" : "Go to login"}
          </Link>
        </Button>
      </PortalInviteLayout>
    );
  }

  const redirectUrl = `/invite-customer-portal?token=${encodeURIComponent(token)}`;
  const customerEmail = customer.email?.toLowerCase() ?? "";

  // Guest: show landing with create account / sign in
  if (!user?.id) {
    return (
      <PortalInviteLayout>
        <InviteStatusIcon
          icon={<UserPlus className="h-8 w-8" />}
          tone="primary"
        />
        <h1 className="text-2xl font-bold mb-2">
          You&apos;re invited to the Customer Portal
        </h1>
        <p className="text-muted-foreground text-sm mb-6">
          Hi {customer.customerName}, you&apos;ve been invited to view your tasks.
          Create an account or sign in with{" "}
          <span className="font-medium text-foreground">{customer.email}</span> to
          get started.
        </p>
        <div className="space-y-3">
          <Button className="w-full" size="lg" asChild>
            <Link
              href={`/signup?redirect=${encodeURIComponent(redirectUrl)}&email=${encodeURIComponent(customer.email)}&invitation=pending`}
            >
              <UserPlus className="mr-2 h-4 w-4" />
              Create account
            </Link>
          </Button>
          <Button variant="outline" className="w-full" size="lg" asChild>
            <Link
              href={`/login?redirect=${encodeURIComponent(redirectUrl)}&email=${encodeURIComponent(customer.email)}&invitation=pending`}
            >
              <LogIn className="mr-2 h-4 w-4" />
              Sign in to accept
            </Link>
          </Button>
        </div>
      </PortalInviteLayout>
    );
  }

  // Authenticated: check email match when customer has an email on file
  let sessionEmail: string | null = user.email?.toLowerCase() ?? null;
  if (!sessionEmail) {
    const [profile] = await db
      .select({ email: profiles.email })
      .from(profiles)
      .where(eq(profiles.userId, user.id))
      .limit(1);
    sessionEmail = profile?.email?.toLowerCase() ?? null;
  }

  if (customerEmail && sessionEmail && customerEmail !== sessionEmail) {
    const switchLoginUrl = `/login?redirect=${encodeURIComponent(redirectUrl)}&email=${encodeURIComponent(customer.email)}&invitation=pending`;
    return (
      <PortalInviteLayout>
        <InviteStatusIcon
          icon={<AlertCircle className="h-8 w-8" />}
          tone="danger"
        />
        <h1 className="text-2xl font-bold mb-2">Wrong account</h1>
        <p className="text-muted-foreground text-sm mb-6">
          This invitation is for{" "}
          <span className="font-medium text-foreground">{customer.email}</span>.
          You are signed in as{" "}
          <span className="font-medium text-foreground">{sessionEmail}</span>.
          Switch accounts to accept.
        </p>
        <div className="space-y-3">
          <SwitchAccountButton loginHref={switchLoginUrl} className="w-full" />
          <Button variant="outline" className="w-full" size="lg" asChild>
            <Link href="/dashboard">Stay signed in</Link>
          </Button>
        </div>
      </PortalInviteLayout>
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
