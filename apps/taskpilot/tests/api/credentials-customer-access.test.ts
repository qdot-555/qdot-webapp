import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockGetServerUser = vi.fn();
const mockGetOrgCredentialAccess = vi.fn();
const mockFindOrgCustomer = vi.fn();
const mockLogAuditEvent = vi.fn(() => Promise.resolve());
const mockEncryptPassword = vi.fn((p: string) => `enc:${p}`);
const mockDecryptPassword = vi.fn((p: string) => p.replace(/^enc:/, ""));

const mockSelectResults: unknown[] = [];
const mockInsertReturning = vi.fn();

function makeChain(result: unknown) {
  const promise = Promise.resolve(result);
  const chain: Record<string, unknown> = {
    from: () => chain,
    leftJoin: () => chain,
    innerJoin: () => chain,
    where: () => chain,
    orderBy: () => chain,
    limit: () => promise,
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
    finally: promise.finally.bind(promise),
  };
  return chain;
}

const mockDb = {
  select: vi.fn(() => makeChain(mockSelectResults.shift() ?? [])),
  insert: vi.fn(() => ({
    values: vi.fn(() => ({
      returning: mockInsertReturning,
    })),
  })),
  update: vi.fn(() => ({
    set: vi.fn(() => ({
      where: vi.fn(() => ({
        returning: vi.fn(async () => []),
      })),
    })),
  })),
  delete: vi.fn(() => ({
    where: vi.fn(async () => undefined),
  })),
};

vi.mock("@/lib/auth", () => ({
  getServerUser: () => mockGetServerUser(),
}));

vi.mock("@/lib/credentials/access", () => ({
  isValidUuid: (v: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v),
  getOrgCredentialAccess: (...args: unknown[]) => mockGetOrgCredentialAccess(...args),
  findOrgCustomer: (...args: unknown[]) => mockFindOrgCustomer(...args),
}));

vi.mock("@/lib/audit/log", () => ({
  logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
}));

vi.mock("@/lib/credential-crypto", () => ({
  encryptPassword: (p: string) => mockEncryptPassword(p),
  decryptPassword: (p: string) => mockDecryptPassword(p),
}));

vi.mock("@/data/store", () => ({
  db: mockDb,
}));

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const CUSTOMER_ID = "22222222-2222-4222-8222-222222222222";
const TYPE_ID = "33333333-3333-4333-8333-333333333333";
const CRED_ID = "44444444-4444-4444-8444-444444444444";

describe("credentials customer access API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelectResults.length = 0;
    mockGetServerUser.mockResolvedValue({ id: "user-1" });
  });

  it("rejects member GET without customerId", async () => {
    mockGetOrgCredentialAccess.mockResolvedValue({ role: "member", canView: true, canManage: false });
    const { GET } = await import("@/app/api/credentials/route");
    const req = new NextRequest(`http://localhost/api/credentials?orgId=${ORG_ID}`);
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it("rejects member GET with invalid customerId", async () => {
    mockGetOrgCredentialAccess.mockResolvedValue({ role: "member", canView: true, canManage: false });
    const { GET } = await import("@/app/api/credentials/route");
    const req = new NextRequest(
      `http://localhost/api/credentials?orgId=${ORG_ID}&customerId=not-a-uuid`
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it("allows member GET for a customer belonging to the org", async () => {
    mockGetOrgCredentialAccess.mockResolvedValue({ role: "member", canView: true, canManage: false });
    mockFindOrgCustomer.mockResolvedValue({
      id: CUSTOMER_ID,
      customerName: "Acme Traders",
      companyName: "Acme Pvt Ltd",
      gstin: "29ABCDE1234F1Z5",
      email: "acme@example.com",
      phoneNumber: "+91 90000 00001",
      removedAt: null,
    });
    mockSelectResults.push(
      [
        {
          entry: {
            id: CRED_ID,
            orgId: ORG_ID,
            customerId: CUSTOMER_ID,
            credentialTypeId: TYPE_ID,
            serialNumber: 1,
            companyName: "Acme Pvt Ltd",
            userIdValue: "acme_gst",
            passwordEncrypted: "enc:secret",
            applicationRefNo: "29ABCDE1234F1Z5",
            fssLicenseNo: null,
            phoneNumber: null,
            mailId: null,
            notes: null,
          },
          customer: {
            id: CUSTOMER_ID,
            customerName: "Acme Traders",
            companyName: "Acme Pvt Ltd",
            gstin: "29ABCDE1234F1Z5",
            email: "acme@example.com",
            phoneNumber: "+91 90000 00001",
          },
        },
      ],
      [], // legacy custom values
      [], // type values
      [] // custom columns
    );

    const { GET } = await import("@/app/api/credentials/route");
    const req = new NextRequest(
      `http://localhost/api/credentials?orgId=${ORG_ID}&customerId=${CUSTOMER_ID}`
    );
    const res = await GET(req);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.credentials).toHaveLength(1);
    expect(body.credentials[0].password).toBe("••••••••");
    expect(body.credentials[0].customer.customerName).toBe("Acme Traders");
  });

  it("denies viewer and collaborator on GET /api/credentials", async () => {
    const { GET } = await import("@/app/api/credentials/route");
    for (const role of ["viewer", "collaborator"] as const) {
      mockGetOrgCredentialAccess.mockResolvedValue({ role, canView: false, canManage: false });
      const req = new NextRequest(
        `http://localhost/api/credentials?orgId=${ORG_ID}&customerId=${CUSTOMER_ID}`
      );
      const res = await GET(req);
      expect(res.status).toBe(403);
    }
  });

  it("denies member on POST /api/credentials and PATCH /api/credentials/[credentialId]", async () => {
    mockGetOrgCredentialAccess.mockResolvedValue({ role: "member", canView: true, canManage: false });
    const { POST } = await import("@/app/api/credentials/route");
    const postRes = await POST(
      new NextRequest("http://localhost/api/credentials", {
        method: "POST",
        body: JSON.stringify({ orgId: ORG_ID, customerId: CUSTOMER_ID, companyName: "Acme" }),
      })
    );
    expect(postRes.status).toBe(403);

    mockSelectResults.push([{ id: CRED_ID, orgId: ORG_ID, customerId: CUSTOMER_ID }]);
    const { PATCH } = await import("@/app/api/credentials/[credentialId]/route");
    const patchRes = await PATCH(
      new NextRequest(`http://localhost/api/credentials/${CRED_ID}`, {
        method: "PATCH",
        body: JSON.stringify({ companyName: "Updated" }),
      }),
      { params: Promise.resolve({ credentialId: CRED_ID }) }
    );
    expect(patchRes.status).toBe(403);
  });

  it("allows owner/admin to create multiple credentials for same customer and type", async () => {
    mockGetOrgCredentialAccess.mockResolvedValue({ role: "owner", canView: true, canManage: true });
    mockFindOrgCustomer.mockResolvedValue({
      id: CUSTOMER_ID,
      customerName: "Acme Traders",
      companyName: "Acme Pvt Ltd",
      gstin: "29ABCDE1234F1Z5",
      email: "acme@example.com",
      phoneNumber: "+91 90000 00001",
      removedAt: null,
    });
    mockInsertReturning
      .mockResolvedValueOnce([
        {
          id: CRED_ID,
          orgId: ORG_ID,
          customerId: CUSTOMER_ID,
          credentialTypeId: TYPE_ID,
          serialNumber: 1,
          companyName: "Acme KA GST",
          passwordEncrypted: "enc:p1",
        },
      ])
      .mockResolvedValueOnce([
        {
          id: "55555555-5555-4555-8555-555555555555",
          orgId: ORG_ID,
          customerId: CUSTOMER_ID,
          credentialTypeId: TYPE_ID,
          serialNumber: 2,
          companyName: "Acme MH GST",
          passwordEncrypted: "enc:p2",
        },
      ]);

    const { POST } = await import("@/app/api/credentials/route");
    const res1 = await POST(
      new NextRequest("http://localhost/api/credentials", {
        method: "POST",
        body: JSON.stringify({
          orgId: ORG_ID,
          customerId: CUSTOMER_ID,
          credentialTypeId: TYPE_ID,
          companyName: "Acme KA GST",
          password: "p1",
        }),
      })
    );
    const res2 = await POST(
      new NextRequest("http://localhost/api/credentials", {
        method: "POST",
        body: JSON.stringify({
          orgId: ORG_ID,
          customerId: CUSTOMER_ID,
          credentialTypeId: TYPE_ID,
          companyName: "Acme MH GST",
          password: "p2",
        }),
      })
    );
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
  });

  it("rejects POST when customerId does not belong to org", async () => {
    mockGetOrgCredentialAccess.mockResolvedValue({ role: "admin", canView: true, canManage: true });
    mockFindOrgCustomer.mockResolvedValue(null);
    const { POST } = await import("@/app/api/credentials/route");
    const res = await POST(
      new NextRequest("http://localhost/api/credentials", {
        method: "POST",
        body: JSON.stringify({
          orgId: ORG_ID,
          customerId: CUSTOMER_ID,
          companyName: "Foreign Customer",
        }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("rejects POST when customerId is missing or null", async () => {
    mockGetOrgCredentialAccess.mockResolvedValue({ role: "owner", canView: true, canManage: true });
    const { POST } = await import("@/app/api/credentials/route");
    const missingRes = await POST(
      new NextRequest("http://localhost/api/credentials", {
        method: "POST",
        body: JSON.stringify({ orgId: ORG_ID, companyName: "Missing Customer" }),
      })
    );
    const nullRes = await POST(
      new NextRequest("http://localhost/api/credentials", {
        method: "POST",
        body: JSON.stringify({ orgId: ORG_ID, customerId: null, companyName: "Null Customer" }),
      })
    );
    expect(missingRes.status).toBe(400);
    expect(nullRes.status).toBe(400);
  });

  it("allows owner/admin to reveal password and denies member and viewer", async () => {
    const { GET } = await import("@/app/api/credentials/[credentialId]/route");
    mockGetOrgCredentialAccess.mockResolvedValue({ role: "admin", canView: true, canManage: true });

    // Owner/admin -> 200 and decrypted password
    mockSelectResults.push(
      [
        {
          id: CRED_ID,
          orgId: ORG_ID,
          customerId: CUSTOMER_ID,
          companyName: "Acme",
          passwordEncrypted: "enc:topsecret",
        },
      ],
      [],
      []
    );
    mockFindOrgCustomer.mockResolvedValue({
      id: CUSTOMER_ID,
      customerName: "Acme Traders",
      companyName: "Acme Pvt Ltd",
      gstin: null,
      email: "a@b.com",
      phoneNumber: "123",
      removedAt: null,
    });

    const okRes = await GET(
      new NextRequest(`http://localhost/api/credentials/${CRED_ID}?revealPassword=true`),
      { params: Promise.resolve({ credentialId: CRED_ID }) }
    );
    const okBody = await okRes.json();
    expect(okRes.status).toBe(200);
    expect(okBody.credential.password).toBe("topsecret");
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "credential.revealed" })
    );

    // Member -> 403 when revealPassword=true
    mockGetOrgCredentialAccess.mockResolvedValue({ role: "member", canView: true, canManage: false });
    mockSelectResults.push([
      {
        id: CRED_ID,
        orgId: ORG_ID,
        customerId: CUSTOMER_ID,
        companyName: "Acme",
        passwordEncrypted: "enc:topsecret",
      },
    ]);
    const memberDeniedRes = await GET(
      new NextRequest(`http://localhost/api/credentials/${CRED_ID}?revealPassword=true`),
      { params: Promise.resolve({ credentialId: CRED_ID }) }
    );
    expect(memberDeniedRes.status).toBe(403);

    // Viewer -> 403
    mockGetOrgCredentialAccess.mockResolvedValue({ role: "viewer", canView: false, canManage: false });
    mockSelectResults.push([
      {
        id: CRED_ID,
        orgId: ORG_ID,
        customerId: CUSTOMER_ID,
        companyName: "Acme",
        passwordEncrypted: "enc:topsecret",
      },
    ]);
    const deniedRes = await GET(
      new NextRequest(`http://localhost/api/credentials/${CRED_ID}?revealPassword=true`),
      { params: Promise.resolve({ credentialId: CRED_ID }) }
    );
    expect(deniedRes.status).toBe(403);
  });
});
