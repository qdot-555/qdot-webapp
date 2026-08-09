import { db } from "@/data/store";
import { profiles, workspaces } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { toCanonicalPhoneOrNull } from "@/lib/auth/profile-lookup";
import { syncPhoneToSupabaseAuth } from "@/lib/auth/sync-phone-to-supabase";
import { profileSearchFields } from "@/lib/search/search-fields";

/**
 * User profile data for creation/update
 */
export interface ProfileData {
  userId: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
  phoneNumber?: string | null;
  pinCode?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  signupSource?: "direct" | "invitation";
}

/**
 * Result of profile setup
 */
export interface SetupResult {
  profile: {
    id: string;
    email: string;
    displayName: string | null;
    activeWorkspaceId: string | null;
  };
  workspace: {
    id: string;
    name: string;
    type: string;
  } | null;
  isNewUser: boolean;
}

/**
 * Creates or updates a user profile and ensures they have a personal workspace.
 * Used during signup and OAuth callback flows.
 */
export async function setupUserProfile(data: ProfileData): Promise<SetupResult> {
  const now = new Date();
  const normalizedEmail = data.email.toLowerCase().trim();

  // Check for existing profile by email or userId
  const existing = await db
    .select({
      id: profiles.id,
      email: profiles.email,
      displayName: profiles.displayName,
      activeWorkspaceId: profiles.activeWorkspaceId,
      userId: profiles.userId,
    })
    .from(profiles)
    .where(eq(profiles.email, normalizedEmail))
    .limit(1);

  let profile: SetupResult["profile"];
  let isNewUser = false;

  if (existing[0]) {
    // Update existing profile - ensure userId is set
    const updateData: Record<string, unknown> = {
      updatedAt: now,
    };
    
    // Only update fields that are provided
    if (data.displayName) updateData.displayName = data.displayName;
    if (data.avatarUrl !== undefined) updateData.avatarUrl = data.avatarUrl;
    if (data.phoneNumber !== undefined) {
      const canonicalPhone = toCanonicalPhoneOrNull(data.phoneNumber);
      updateData.phoneNumber = canonicalPhone;
      Object.assign(updateData, profileSearchFields({ phoneNumber: canonicalPhone }));
    }
    if (data.pinCode !== undefined) updateData.pinCode = data.pinCode;
    if (data.city !== undefined) updateData.city = data.city;
    if (data.state !== undefined) updateData.state = data.state;
    if (data.country !== undefined) updateData.country = data.country;
    
    // Ensure userId is set (may be missing for profiles created before multi-tenancy)
    if (!existing[0].userId && data.userId) {
      updateData.userId = data.userId;
    }

    const [updated] = await db
      .update(profiles)
      .set(updateData)
      .where(eq(profiles.email, normalizedEmail))
      .returning({
        id: profiles.id,
        email: profiles.email,
        displayName: profiles.displayName,
        activeWorkspaceId: profiles.activeWorkspaceId,
      });

    profile = updated;
  } else {
    // Create new profile
    isNewUser = true;
    const canonicalPhone = toCanonicalPhoneOrNull(data.phoneNumber);
    const [inserted] = await db
      .insert(profiles)
      .values({
        userId: data.userId,
        email: normalizedEmail,
        displayName: data.displayName,
        avatarUrl: data.avatarUrl ?? null,
        phoneNumber: canonicalPhone,
        pinCode: data.pinCode ?? null,
        city: data.city ?? null,
        state: data.state ?? null,
        country: data.country ?? null,
        signupSource: data.signupSource ?? "direct",
        ...profileSearchFields({ phoneNumber: canonicalPhone }),
        createdAt: now,
        updatedAt: now,
      })
      .returning({
        id: profiles.id,
        email: profiles.email,
        displayName: profiles.displayName,
        activeWorkspaceId: profiles.activeWorkspaceId,
      });

    profile = inserted;
  }

  const canonicalPhoneForSync = toCanonicalPhoneOrNull(data.phoneNumber);
  if (canonicalPhoneForSync && data.userId) {
    const sync = await syncPhoneToSupabaseAuth(data.userId, canonicalPhoneForSync);
    if (!sync.ok) {
      console.warn(
        "[user-setup] failed to sync phone to Supabase auth:",
        sync.error
      );
    }
  }

  // Ensure user has a personal workspace
  let workspace: SetupResult["workspace"] = null;

  const existingWorkspace = await db
    .select({ id: workspaces.id, name: workspaces.name, type: workspaces.type })
    .from(workspaces)
    .where(
      and(
        eq(workspaces.type, "personal"),
        eq(workspaces.ownerUserId, data.userId)
      )
    )
    .limit(1);

  if (existingWorkspace[0]) {
    workspace = existingWorkspace[0];
  } else {
    // Create personal workspace
    const workspaceName = `${data.displayName}'s Workspace`;
    const workspaceSlug = `${normalizedEmail.split("@")[0]}-personal-${Date.now()}`;

    const [newWorkspace] = await db
      .insert(workspaces)
      .values({
        type: "personal",
        ownerUserId: data.userId,
        name: workspaceName,
        slug: workspaceSlug,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: workspaces.id, name: workspaces.name, type: workspaces.type });

    workspace = newWorkspace;

    // Set as active workspace if profile doesn't have one
    if (!profile.activeWorkspaceId) {
      await db
        .update(profiles)
        .set({ activeWorkspaceId: newWorkspace.id, updatedAt: now })
        .where(eq(profiles.id, profile.id));

      profile.activeWorkspaceId = newWorkspace.id;
    }
  }

  return { profile, workspace, isNewUser };
}

