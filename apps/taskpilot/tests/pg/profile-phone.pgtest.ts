import { afterAll, describe, expect, it, vi } from "vitest";
import { openTestDb } from "./race-db";

// Saving a profile with a phone number another account already uses (unique phone_digits, the
// OTP login identity) says so in plain words, and never shows the database query.
const h = vi.hoisted(() => ({ user: null as null | { id: string; email: string } }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));
vi.mock("@/lib/auth/sync-phone-to-supabase", () => ({ syncPhoneToSupabaseAuth: async () => ({ ok: true }) }));

const db = openTestDb();
afterAll(() => db.end());
const req = (body: unknown) => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL("http://x/api/profile"), url: "http://x/api/profile", headers: new Headers() }) as never;

async function newUser() {
  const id = crypto.randomUUID();
  const email = `phone-${id.slice(0, 8)}@example.test`;
  await db.raw`insert into profiles (user_id, email) values (${id}, ${email})`;
  return { id, email };
}

describe("profile phone number", () => {
  it("a number already used by another account gets a clear message", async () => {
    const { PATCH } = await import("@/app/api/profile/route");
    const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
    h.user = await newUser();
    const first = (await PATCH(req({ displayName: "First", phoneNumber: phone }))) as Response;
    expect(first.status, JSON.stringify(await first.clone().json())).toBe(200);

    h.user = await newUser();
    const res = (await PATCH(req({ displayName: "Second", phoneNumber: phone }))) as Response;
    const body = await res.json();
    expect(res.status).toBe(409);
    expect(body.error).toBe("This phone number is already used by another account. Use a different number.");
    expect(JSON.stringify(body)).not.toContain("Failed query");
  });
});
