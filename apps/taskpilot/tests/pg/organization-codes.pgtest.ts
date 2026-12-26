import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { openTestDb } from "./race-db";
import { isValidOrganizationCode } from "@/lib/organization-code";

// System-generated organization codes on real PostgreSQL (migration 0093), through the real routes:
// * creating an organization generates country + 13 digits from the chosen country (or the owner's
//   profile country, else India); a code sent by the client is ignored;
// * the code never changes: updating the organization can change its country, not its code;
// * the database keeps codes unique and well-formed, and its generator agrees with the app's;
// * a generated code that is already taken is replaced by a new one.

const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  /** Codes the generator returns first (to force a collision), then real ones. */
  forced: [] as string[],
}));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<Record<string, unknown>>()), getServerUser: async () => h.user }));
vi.mock("@/lib/organization-code", async (orig) => {
  const real = await orig<typeof import("@/lib/organization-code")>();
  return { ...real, generateOrganizationCode: (cc: string) => h.forced.shift() ?? real.generateOrganizationCode(cc) };
});
vi.mock("@/lib/notifications/create", () => ({ createNotification: async () => {}, createNotifications: async () => {} }));
vi.mock("@/lib/workspace-middleware", async (orig) => ({ ...(await orig<Record<string, unknown>>()), setWorkspaceCookie: async () => {} }));

const db = openTestDb();
const req = (body?: unknown) => ({ json: async () => body, get body() { return body === undefined ? null : new Response(JSON.stringify(body)).body; }, nextUrl: new URL("http://x/api"), url: "http://x/api", headers: new Headers() }) as never;

async function newUser(country: string | null = null) {
  const id = crypto.randomUUID();
  const email = `owner-${id.slice(0, 8)}@example.test`;
  await db.raw`insert into profiles (user_id, email, country) values (${id}, ${email}, ${country})`;
  h.user = { id, email };
  return id;
}
async function create(body: Record<string, unknown>) {
  const { POST } = await import("@/app/api/organizations/route");
  const res = (await POST(req({ name: `Code Test ${crypto.randomUUID().slice(0, 6)}`, ...body }))) as Response;
  return { status: res.status, body: await res.json() };
}
const row = async (orgId: string) =>
  (await db.raw`select organization_code, country_code from organizations where id = ${orgId}`)[0] as {
    organization_code: string;
    country_code: string;
  };

beforeAll(async () => {
  await newUser();
});
afterAll(() => db.end());

describe("creating an organization", () => {
  it("generates the code from the chosen country", async () => {
    const r = await create({ countryCode: "us" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const code = r.body.organization.organizationCode as string;
    expect(code).toMatch(/^US[0-9]{13}$/);
    expect(isValidOrganizationCode(code)).toBe(true);
    expect(r.body.organization.countryCode).toBe("US");
    expect(await row(r.body.organization.id)).toEqual({ organization_code: code, country_code: "US" });
  });

  it("ignores a code sent by the client", async () => {
    const r = await create({ countryCode: "IN", organizationCode: "ACME" });
    expect(r.status).toBe(200);
    expect(r.body.organization.organizationCode).toMatch(/^IN[0-9]{13}$/);
  });

  it("without a country, uses the owner's profile country, else India", async () => {
    await newUser("United Kingdom");
    expect((await create({})).body.organization.organizationCode).toMatch(/^GB/);
    await newUser("Other");
    expect((await create({})).body.organization.organizationCode).toMatch(/^IN/);
    await newUser(null);
    expect((await create({})).body.organization.organizationCode).toMatch(/^IN/);
  });

  it("rejects a country that does not exist", async () => {
    const r = await create({ countryCode: "XX" });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("Choose a valid country");
  });

  it("draws a new code when the generated one is already taken", async () => {
    const taken = (await create({ countryCode: "IN" })).body.organization.organizationCode as string;
    h.forced.push(taken, taken);
    const r = await create({ countryCode: "IN" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.organization.organizationCode).not.toBe(taken);
    expect(isValidOrganizationCode(r.body.organization.organizationCode)).toBe(true);
    expect(h.forced).toEqual([]);
  });
});

describe("after creation", () => {
  it("the code never changes; the country can", async () => {
    await newUser();
    const created = (await create({ countryCode: "IN" })).body.organization;
    const { PATCH } = await import("@/app/api/organizations/[orgId]/route");
    const res = (await PATCH(req({ name: "Renamed Co", countryCode: "SG", organizationCode: "IN0000000000004" }), {
      params: Promise.resolve({ orgId: created.id }),
    })) as Response;
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(body.organization).toMatchObject({ organizationCode: created.organizationCode, countryCode: "SG" });
    expect(await row(created.id)).toEqual({ organization_code: created.organizationCode, country_code: "SG" });

    const bad = (await PATCH(req({ countryCode: "ZZ" }), { params: Promise.resolve({ orgId: created.id }) })) as Response;
    expect(bad.status).toBe(400);
  });
});

describe("the database", () => {
  it("keeps codes unique and well-formed", async () => {
    const [{ organization_code: existing }] = await db.raw`select organization_code from organizations limit 1`;
    const insert = (code: string, country = "IN") =>
      db.raw`insert into organizations (name, organization_code, country_code, org_identifier)
             values ('Direct', ${code}, ${country}, ${crypto.randomUUID().slice(0, 10)})`;
    await expect(insert(existing)).rejects.toThrow(/organizations_organization_code_key/);
    await expect(insert("ACME")).rejects.toThrow(/organizations_organization_code_format/);
    await expect(insert("IN12345")).rejects.toThrow(/organizations_organization_code_format/);
    await expect(insert(existing.slice(0, 2) + "9" + existing.slice(3), "india")).rejects.toThrow(/organizations_country_code_format/);
  });

  it("generates the same kind of code as the app, and checks the app's codes the same way", async () => {
    const fromDb = (await db.raw`select generate_organization_code('IN') as c from generate_series(1, 300)`).map((r) => r.c as string);
    for (const c of fromDb) expect(isValidOrganizationCode(c), c).toBe(true);

    const { generateOrganizationCode } = await vi.importActual<typeof import("@/lib/organization-code")>("@/lib/organization-code");
    const fromApp = Array.from({ length: 300 }, () => generateOrganizationCode("AE"));
    const checked = await db.raw`select bool_and(is_valid_organization_code(c)) as ok from unnest(${fromApp}::text[]) c`;
    expect(checked[0].ok).toBe(true);
    const typo = fromApp[0].slice(0, 5) + String((Number(fromApp[0][5]) + 1) % 10) + fromApp[0].slice(6);
    expect((await db.raw`select is_valid_organization_code(${typo}) as ok`)[0].ok).toBe(false);
  });
});
