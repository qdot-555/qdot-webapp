import { redirect } from "next/navigation";
import { db } from "@/data/store";
import { organizations } from "@/db/schema";
import { eq } from "drizzle-orm";
import OrgAccessDenied from "./OrgAccessDenied";

interface PageProps {
  params: Promise<{ identifier: string }>;
  searchParams: Promise<{ error?: string }>;
}

/**
 * Deep link page for organization switching
 * URL: /org/[identifier]
 *
 * This page handles deep links to organizations:
 * 1. Redirects to API route handler which sets cookies and switches workspace
 * 2. If error query param present, shows appropriate error UI
 *
 * The actual switching logic is in /api/org/[identifier]/switch
 * because cookies can only be set in Route Handlers or Server Actions called from Client Components.
 */
export default async function OrgDeepLinkPage({ params, searchParams }: PageProps) {
  const { identifier } = await params;
  const { error } = await searchParams;

  // If there's an error query param, show the appropriate error UI
  if (error === "not_found") {
    return <OrgAccessDenied reason="not_found" />;
  }

  if (error === "no_access") {
    // Try to get org name for better UX
    const [org] = await db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.orgIdentifier, identifier))
      .limit(1);

    return <OrgAccessDenied reason="no_access" organizationName={org?.name} />;
  }

  // No error - redirect to the API route handler that does the actual switching
  redirect(`/api/org/${identifier}/switch`);
}

