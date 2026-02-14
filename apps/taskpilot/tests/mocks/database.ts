import { vi } from "vitest";

// In-memory test database
export interface TestProfile {
  id: string;
  userId: string;
  email: string;
  displayName: string | null;
  activeWorkspaceId: string | null;
  signupSource: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TestWorkspace {
  id: string;
  type: "personal" | "organization";
  name: string;
  slug: string | null;
  orgId: string | null;
  ownerUserId: string | null;
  iconUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TestOrganization {
  id: string;
  name: string;
  slug: string | null;
  description: string | null;
  logoUrl: string | null;
  ownerUserId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TestMembership {
  id: string;
  orgId: string;
  workspaceId: string;
  userId: string;
  role: "owner" | "admin" | "member" | "viewer";
  status: "active" | "inactive" | "pending";
  createdAt: Date;
  updatedAt: Date;
}

export interface TestInvitation {
  id: string;
  orgId: string;
  email: string;
  role: "admin" | "member" | "viewer";
  token: string;
  status: "pending" | "accepted" | "declined" | "expired" | "revoked";
  invitedByUserId: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

// In-memory database store
export const testDb = {
  profiles: new Map<string, TestProfile>(),
  workspaces: new Map<string, TestWorkspace>(),
  organizations: new Map<string, TestOrganization>(),
  memberships: new Map<string, TestMembership>(),
  invitations: new Map<string, TestInvitation>(),
  
  clear() {
    this.profiles.clear();
    this.workspaces.clear();
    this.organizations.clear();
    this.memberships.clear();
    this.invitations.clear();
  },
};

// Factory functions for test data
export function createTestProfile(data: Partial<TestProfile> & { userId: string; email: string }): TestProfile {
  const profile: TestProfile = {
    id: `profile-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    displayName: null,
    activeWorkspaceId: null,
    signupSource: "direct",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...data,
  };
  testDb.profiles.set(profile.id, profile);
  return profile;
}

export function createTestWorkspace(data: Partial<TestWorkspace> & { name: string }): TestWorkspace {
  const workspace: TestWorkspace = {
    id: `workspace-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    type: "personal",
    slug: data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    orgId: null,
    ownerUserId: null,
    iconUrl: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...data,
  };
  testDb.workspaces.set(workspace.id, workspace);
  return workspace;
}

export function createTestOrganization(data: Partial<TestOrganization> & { name: string; ownerUserId: string }): TestOrganization {
  const org: TestOrganization = {
    id: `org-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    slug: data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    description: null,
    logoUrl: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...data,
  };
  testDb.organizations.set(org.id, org);
  return org;
}

export function createTestMembership(data: Partial<TestMembership> & { orgId: string; workspaceId: string; userId: string }): TestMembership {
  const membership: TestMembership = {
    id: `membership-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    role: "member",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...data,
  };
  testDb.memberships.set(membership.id, membership);
  return membership;
}

export function createTestInvitation(data: Partial<TestInvitation> & { orgId: string; email: string; invitedByUserId: string }): TestInvitation {
  const invitation: TestInvitation = {
    id: `invitation-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    role: "member",
    token: `inv_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
    status: "pending",
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    createdAt: new Date(),
    updatedAt: new Date(),
    ...data,
  };
  testDb.invitations.set(invitation.id, invitation);
  return invitation;
}

