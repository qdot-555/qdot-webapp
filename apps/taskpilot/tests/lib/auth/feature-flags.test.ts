import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  getAuthProvider,
  getAuthProviderClient,
  isMsg91AuthEnabled,
  isMsg91AuthEnabledClient,
} from "@/lib/auth/feature-flags";

describe("auth/feature-flags", () => {
  let originalServer: string | undefined;
  let originalClient: string | undefined;

  beforeEach(() => {
    originalServer = process.env.AUTH_PROVIDER;
    originalClient = process.env.NEXT_PUBLIC_AUTH_PROVIDER;
    delete process.env.AUTH_PROVIDER;
    delete process.env.NEXT_PUBLIC_AUTH_PROVIDER;
  });

  afterEach(() => {
    if (originalServer === undefined) delete process.env.AUTH_PROVIDER;
    else process.env.AUTH_PROVIDER = originalServer;
    if (originalClient === undefined) delete process.env.NEXT_PUBLIC_AUTH_PROVIDER;
    else process.env.NEXT_PUBLIC_AUTH_PROVIDER = originalClient;
  });

  it("defaults to supabase on the server when unset", () => {
    expect(getAuthProvider()).toBe("supabase");
    expect(isMsg91AuthEnabled()).toBe(false);
  });

  it("defaults to supabase on the client when unset", () => {
    expect(getAuthProviderClient()).toBe("supabase");
    expect(isMsg91AuthEnabledClient()).toBe(false);
  });

  it("recognizes msg91_custom value (case-insensitive) on server", () => {
    process.env.AUTH_PROVIDER = "MSG91_CUSTOM";
    expect(getAuthProvider()).toBe("msg91_custom");
    expect(isMsg91AuthEnabled()).toBe(true);
  });

  it("recognizes msg91_custom value (case-insensitive) on client", () => {
    process.env.NEXT_PUBLIC_AUTH_PROVIDER = "msg91_custom";
    expect(getAuthProviderClient()).toBe("msg91_custom");
    expect(isMsg91AuthEnabledClient()).toBe(true);
  });

  it("treats unknown values as supabase", () => {
    process.env.AUTH_PROVIDER = "something-else";
    expect(getAuthProvider()).toBe("supabase");
  });
});
