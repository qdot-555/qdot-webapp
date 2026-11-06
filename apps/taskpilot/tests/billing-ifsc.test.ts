import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearIfscCache, lookupIfsc, normalizeIfsc, parseIfscResponse } from "@/lib/billing/ifsc";

const SBI = {
  BANK: "State Bank of India",
  IFSC: "SBIN0000813",
  BRANCH: "BANGALORE",
  CITY: "BANGALORE URBAN",
  DISTRICT: "BANGLORE",
  STATE: "KARNATAKA",
  ADDRESS: "POST BAG NO.5310, STATE BANK ROAD, BANGLORE 560001",
  UPI: true,
};

const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("IFSC lookup", () => {
  beforeEach(() => clearIfscCache());

  it("accepts only an 11-character IFSC, upper-casing it", () => {
    expect(normalizeIfsc(" sbin0000813 ")).toBe("SBIN0000813");
    expect(normalizeIfsc("SBIN1000813")).toBeNull(); // fifth character must be 0
    expect(normalizeIfsc("SBIN000081")).toBeNull();
    expect(normalizeIfsc("SBIN0000813/../x")).toBeNull();
    expect(normalizeIfsc(null)).toBeNull();
  });

  it("reduces the directory's answer to bank, branch and place", () => {
    expect(parseIfscResponse(SBI, "SBIN0000813")).toEqual({
      ifsc: "SBIN0000813",
      bank: "State Bank of India",
      branch: "BANGALORE",
      city: "BANGALORE URBAN",
      district: "BANGLORE",
      state: "KARNATAKA",
      address: "POST BAG NO.5310, STATE BANK ROAD, BANGLORE 560001",
    });
    expect(parseIfscResponse({ BANK: "X" }, "SBIN0000813")).toBeNull();
    expect(parseIfscResponse("Not Found", "SBIN0000813")).toBeNull();
  });

  it("finds a branch, and asks only once for the same code", async () => {
    const f = reply(200, SBI);
    const a = await lookupIfsc("SBIN0000813", f);
    const b = await lookupIfsc("SBIN0000813", f);
    expect(a).toEqual({ found: true, branch: expect.objectContaining({ bank: "State Bank of India", branch: "BANGALORE" }) });
    expect(b).toEqual(a);
    expect(f).toHaveBeenCalledTimes(1);
    expect(vi.mocked(f).mock.calls[0][0]).toBe("https://ifsc.razorpay.com/SBIN0000813");
  });

  it("says not found for an unknown code", async () => {
    await expect(lookupIfsc("HDFC0ZZZZZZ", reply(404, "Not Found"))).resolves.toEqual({ found: false });
  });

  it("throws when the directory is down, and does not remember it", async () => {
    await expect(lookupIfsc("SBIN0000813", reply(503, {}))).rejects.toThrow("503");
    // A 200 that is not a branch (a maintenance page) is an error, not "not found",
    // so it is not cached and the next try reaches the directory again.
    await expect(lookupIfsc("SBIN0000813", reply(200, "<html>down</html>"))).rejects.toThrow(/could not be read/);
    await expect(lookupIfsc("SBIN0000813", reply(200, SBI))).resolves.toMatchObject({ found: true });
  });
});
