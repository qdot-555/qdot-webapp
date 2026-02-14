import { NextRequest, NextResponse } from "next/server";
import { getServerUser } from "@/lib/auth";
import { validateOrganizationDeletion } from "@/lib/organization-deletion";

type RouteContext = {
  params: Promise<{ orgId: string }>;
};

/**
 * GET /api/organizations/[orgId]/deletion-check
 * Check if organization can be deleted and get deletion summary
 * 
 * This endpoint provides pre-deletion validation without actually deleting anything.
 * It returns:
 * - Whether the user can delete the organization
 * - Summary of data that will be deleted
 * - Warnings about the impact
 * - Any errors preventing deletion
 * 
 * @returns Validation result with deletion summary
 */
export async function GET(
  req: NextRequest,
  context: RouteContext
) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await context.params;

  try {
    const validation = await validateOrganizationDeletion(orgId, user.id);

    if (!validation.canDelete) {
      return NextResponse.json(
        {
          ok: false,
          canDelete: false,
          errors: validation.errors,
        },
        { status: validation.isOwner ? 400 : 403 }
      );
    }

    return NextResponse.json({
      ok: true,
      canDelete: true,
      organizationName: validation.organizationName,
      summary: validation.summary,
      warnings: validation.warnings,
    });

  } catch (error) {
    console.error("Error checking organization deletion:", error);
    return NextResponse.json(
      { ok: false, error: "Failed to check deletion status" },
      { status: 500 }
    );
  }
}

