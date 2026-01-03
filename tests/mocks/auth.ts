// Test user type - simplified for testing
export interface TestUser {
  id: string;
  email: string;
}

// Test user factory
export function createMockUser(overrides: Partial<TestUser> = {}): TestUser {
  return {
    id: "test-user-id-1",
    email: "test@example.com",
    ...overrides,
  };
}

// Multiple test users for isolation testing
export const testUsers = {
  user1: { id: "user-1-uuid", email: "user1@example.com" } as TestUser,
  user2: { id: "user-2-uuid", email: "user2@example.com" } as TestUser,
  admin: { id: "admin-uuid", email: "admin@example.com" } as TestUser,
  viewer: { id: "viewer-uuid", email: "viewer@example.com" } as TestUser,
};

