import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parsePostalPinCodeResponse,
  parseVercelPincodeResponse,
} from "@/lib/location/pincode";

describe("parseVercelPincodeResponse", () => {
  it("parses Karnataka pin 560016", () => {
    const result = parseVercelPincodeResponse({
      message: "ok",
      data: [
        {
          pincode: "560016",
          office: "Doorvaninagar S.O",
          district: "BENGALURU URBAN",
          state: "KARNATAKA",
        },
        {
          pincode: "560016",
          office: "Ramamurthy Nagar S.O",
          district: "BENGALURU URBAN",
          state: "KARNATAKA",
        },
      ],
    });

    expect(result).toEqual({
      state: "Karnataka",
      city: "Bengaluru Urban",
      areas: ["Doorvaninagar", "Ramamurthy Nagar"],
    });
  });
});

describe("parsePostalPinCodeResponse", () => {
  it("parses legacy array-wrapped response", () => {
    const result = parsePostalPinCodeResponse([
      {
        Status: "Success",
        PostOffice: [
          {
            State: "Karnataka",
            District: "Bangalore",
            Name: "Doorvaninagar",
          },
        ],
      },
    ]);

    expect(result?.state).toBe("Karnataka");
    expect(result?.city).toBe("Bangalore");
  });

  it("parses a successful object response", () => {
    const result = parsePostalPinCodeResponse({
      Status: "Success",
      PostOffice: [
        {
          State: "Maharashtra",
          District: "Mumbai",
          Name: "Fort",
        },
      ],
    });

    expect(result).toEqual({
      state: "Maharashtra",
      city: "Mumbai",
      areas: ["Fort"],
    });
  });

  it("returns null when lookup fails", () => {
    expect(parsePostalPinCodeResponse({ Status: "Error", PostOffice: [] })).toBeNull();
    expect(parsePostalPinCodeResponse([{ Status: "Success", PostOffice: [] }])).toBeNull();
  });
});

describe("fetchIndianPinCode", () => {
  const ANSWER = {
    message: "ok",
    data: [{ pincode: "560001", office: "Bangalore GPO", district: "BENGALURU", state: "KARNATAKA" }],
  };

  /** The directory URL is read when the module loads, so each test needs it fresh. */
  async function reload() {
    vi.resetModules();
    return import("@/lib/location/pincode");
  }

  function stubFetch() {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return { ok: true, json: async () => ANSWER } as unknown as Response;
    });
    return calls;
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("does not ask for a PIN before it has six digits", async () => {
    const calls = stubFetch();
    const { fetchIndianPinCode } = await reload();

    expect(await fetchIndianPinCode("5600")).toBeNull();
    expect(await fetchIndianPinCode("abcdef")).toBeNull();
    expect(calls).toEqual([]);
  });

  it("calls the configured directory, with one slash before the PIN", async () => {
    // Written with a trailing slash, which is how a URL is usually pasted.
    vi.stubEnv("PINCODE_API_BASE_URL", "https://pins.example/api/v1/pincode/");
    const calls = stubFetch();
    const { fetchIndianPinCode } = await reload();

    expect(await fetchIndianPinCode("560001")).toEqual({
      state: "Karnataka",
      city: "Bengaluru",
      areas: ["Bangalore GPO"],
    });
    expect(calls).toEqual(["https://pins.example/api/v1/pincode/560001"]);
  });
});
